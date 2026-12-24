// Renocon Project Builder — Quotation Submission & Confirmation Edge Function
//
// POST /functions/v1/quotes
//   Validates and normalizes a builder submission, recalculates the estimate
//   from the active server-side pricing configuration, hashes attachment
//   tokens, computes a canonical payload fingerprint and calls the transactional
//   submit_quotation_request RPC. An Idempotency-Key header (UUID) is required.
//   Exact replays return the original stored 201 response; a reused key with a
//   different canonical payload returns 409.
//
// GET /functions/v1/quotes/:reference
//   Validates the REN-YYYY-NNNNN reference, applies a confirmation rate limit
//   and returns the approved non-PII confirmation contract.
//
// Auth/secrets: uses the service-role key server-side only. The browser only
// sends the public anon key (apikey header), never a service-role key. No
// client-supplied totals, estimates or pricing versions are trusted.

import { serve } from 'https://deno.land/std@0.177.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { SERVICE_KEYS } from '../_shared/domain/builder-schema.js'
import { sanitiseServiceConfig } from '../_shared/domain/builder-sanitize.js'
import {
  validateCustomer,
  validateProjectDetails,
  validateProjectType,
  validateServiceConfig,
  validateServices,
} from '../_shared/domain/builder-validation.js'
import {
  normalisePricingConfig,
  validatePricingConfig,
} from '../_shared/domain/pricing-config.js'
import { calculateEstimate } from '../_shared/domain/pricing-engine.js'
import { describeService } from '../_shared/domain/builder-summary.js'
import {
  computeSubmissionFingerprint,
  isValidIdempotencyKey,
  sha256Hex,
} from '../_shared/domain/quote-canonical.js'
import {
  resolveMailConfig,
  sanitizeEmailError,
} from '../_shared/email-templates.js'

const ALLOWED_ORIGINS = [
  'https://isaactheskipper.github.io',
  'http://localhost:5173',
]

const MAX_BODY_BYTES = 1_000_000
const MAX_ATTACHMENTS = 8
const MAX_UPLOAD_TOKEN_LENGTH = 512
const SUBMIT_RATE_LIMIT = 30
const CONFIRM_RATE_LIMIT = 120

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const REFERENCE_RE = /^REN-\d{4}-\d{5}$/

const clean = (value: unknown) => String(value ?? '').trim()

function corsHeaders(origin: string | null): Record<string, string> {
  const allowOrigin = origin && ALLOWED_ORIGINS.includes(origin) ? origin : ''
  return {
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, idempotency-key',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Origin': allowOrigin,
    Vary: 'Origin',
  }
}

function jsonBody(payload: unknown, status: number, origin: string | null): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      ...corsHeaders(origin),
    },
  })
}

function errorResponse(message: string, status: number, origin: string | null, extra: Record<string, unknown> = {}) {
  return jsonBody({ error: message, ...extra }, status, origin)
}

function logError(label: string, error: unknown) {
  const safe = sanitizeEmailError(error).replace(/[\r\n\t]+/g, ' ').slice(0, 300)
  console.error(`[quotes] ${label}: ${safe}`)
}

// Trusted client IP only (Cloudflare sets cf-connecting-ip). Client-supplied
// forwarding headers are never trusted.
function getClientIP(req: Request): string {
  const cfConnectingIP = req.headers.get('cf-connecting-ip')
  if (cfConnectingIP && /^[0-9a-fA-F:.]+$/.test(cfConnectingIP.trim())) {
    return cfConnectingIP.trim()
  }
  return 'unknown'
}

function readMailEnv(): Record<string, string | undefined> {
  const keys = [
    'SMTP_URL',
    'SMTP_HOST',
    'SMTP_PORT',
    'SMTP_SECURE',
    'SMTP_USER',
    'SMTP_PASS',
    'MAIL_FROM',
    'QUOTATION_RECIPIENT_EMAIL',
    'APP_PUBLIC_URL',
  ]
  const env: Record<string, string | undefined> = {}
  for (const key of keys) env[key] = Deno.env.get(key)
  return env
}

async function checkRateLimit(
  supabase: any,
  namespace: 'quotation-submit' | 'quotation-confirm',
  ipHash: string,
  limit: number,
): Promise<{ ok: true } | { ok: false; status: number; message: string }> {
  const { data, error } = await supabase.rpc('check_api_rate_limit', {
    p_namespace: namespace,
    p_client_hash: ipHash,
  })
  if (error) {
    logError('Rate limit check failed', error)
    return { ok: false, status: 500, message: 'Quotation service is temporarily unavailable. Please try again shortly.' }
  }
  if (typeof data === 'number' && data > limit) {
    return {
      ok: false,
      status: 429,
      message: 'Too many quotation requests. Please wait a few minutes and try again.',
    }
  }
  return { ok: true }
}

async function fetchActivePricing(supabase: any) {
  const { data: row, error } = await supabase
    .from('pricing_configs')
    .select('version, status, config_json')
    .eq('is_active', true)
    .limit(1)
    .maybeSingle()

  if (error) {
    logError('Active pricing lookup failed', error)
    return { pricing: null, error: true as const }
  }
  if (!row || !row.config_json) {
    console.error('[quotes] No active pricing configuration is available')
    return { pricing: null, error: true as const }
  }

  let rawConfig = row.config_json
  if (typeof rawConfig === 'string') {
    try {
      rawConfig = JSON.parse(rawConfig)
    } catch {
      console.error('[quotes] Active pricing configuration JSON is invalid')
      return { pricing: null, error: true as const }
    }
  }

  let pricing: any
  let configErrors: string[]
  try {
    pricing = normalisePricingConfig({
      ...(rawConfig && typeof rawConfig === 'object' ? rawConfig : {}),
      version: rawConfig?.version || row.version,
      status: rawConfig?.status || row.status || 'UNAPPROVED',
    })
    configErrors = validatePricingConfig(pricing)
  } catch (error) {
    logError('Active pricing configuration could not be normalised', error)
    return { pricing: null, error: true as const }
  }
  if (configErrors.length > 0) {
    console.error(`[quotes] Active pricing configuration is invalid (${configErrors.length} errors)`)
    return { pricing: null, error: true as const }
  }
  return { pricing, error: false as const }
}

function validateSubmission(body: any, pricing: any) {
  const enabled = SERVICE_KEYS.filter((key) => pricing.services?.[key]?.enabled !== false)
  const fieldErrors: Record<string, unknown> = {}

  const projectType = clean(body.projectType)
  const projectTypeError = validateProjectType(projectType)
  if (projectTypeError) fieldErrors.projectType = projectTypeError

  const servicesError = validateServices(body.services, enabled)
  if (servicesError) fieldErrors.services = servicesError
  const services = Array.isArray(body.services) ? [...new Set(body.services)] : []

  const configs: Record<string, any> = {}
  for (const key of services) {
    if (!SERVICE_KEYS.includes(key) || !enabled.includes(key)) continue
    const sanitised = sanitiseServiceConfig(key, body.configs?.[key])
    configs[key] = sanitised
    const errors = validateServiceConfig(key, sanitised)
    if (Object.keys(errors).length > 0) {
      fieldErrors[`configs.${key}`] = {
        message: 'Please review this service configuration.',
        errors,
      }
    }
  }

  const details = {
    location: clean(body.details?.location),
    address: clean(body.details?.address),
    budget: clean(body.details?.budget),
    notes: clean(body.details?.notes),
  }
  const detailErrors = validateProjectDetails(details)
  for (const [key, message] of Object.entries(detailErrors)) {
    fieldErrors[`details.${key}`] = message
  }

  const customer = {
    name: clean(body.customer?.name),
    email: clean(body.customer?.email).toLowerCase(),
    phone: clean(body.customer?.phone),
    company: clean(body.customer?.company),
  }
  const customerErrors = validateCustomer(customer)
  for (const [key, message] of Object.entries(customerErrors)) {
    fieldErrors[`customer.${key}`] = message
  }

  const attachmentsInput = Array.isArray(body.attachments) ? body.attachments : []
  const seenAttachmentIds = new Set<string>()
  for (const item of attachmentsInput) {
    const id = clean(item?.id)
    const token = clean(item?.token)
    if (
      !UUID_RE.test(id) ||
      !token ||
      token.length > MAX_UPLOAD_TOKEN_LENGTH ||
      seenAttachmentIds.has(id.toLowerCase())
    ) {
      fieldErrors.attachments = 'One or more attachments are invalid.'
      break
    }
    seenAttachmentIds.add(id.toLowerCase())
  }
  if (attachmentsInput.length > MAX_ATTACHMENTS) {
    fieldErrors.attachments = `You can upload up to ${MAX_ATTACHMENTS} files.`
  }

  return {
    fieldErrors,
    normalized: {
      projectType,
      services,
      configs,
      details,
      customer,
      attachmentsInput,
    },
  }
}

function handleRpcError(error: any, origin: string | null): Response {
  const token = String(error?.message || '')
  if (token.includes('IDEMPOTENCY_KEY_PAYLOAD_MISMATCH')) {
    return errorResponse(
      'This quotation request conflicts with a previous submission. Please try again.',
      409,
      origin,
      { code: 'IDEMPOTENCY_KEY_PAYLOAD_MISMATCH' },
    )
  }
  if (token.includes('ATTACHMENT_EXPIRED')) {
    return errorResponse('One or more uploaded files have expired. Please re-upload them.', 400, origin)
  }
  if (token.includes('ATTACHMENT_INVALID')) {
    return errorResponse('One or more uploaded files could not be verified.', 403, origin)
  }
  if (token.includes('ATTACHMENT_UNAVAILABLE') || token.includes('ATTACHMENT_LIMIT_EXCEEDED')) {
    return errorResponse('One or more uploaded files are no longer available. Please re-upload them.', 400, origin)
  }
  if (token.includes('REFERENCE_SEQUENCE_EXHAUSTED')) {
    logError('Reference sequence exhausted', error)
    return errorResponse('We could not assign a quotation reference. Please try again shortly.', 503, origin)
  }
  if (
    token.includes('IDEMPOTENCY_KEY_REQUIRED') ||
    token.includes('IDEMPOTENCY_FINGERPRINT_INVALID') ||
    token.includes('INVALID_')
  ) {
    return errorResponse('Invalid quotation request.', 400, origin)
  }
  logError('Quotation submission RPC failed', error)
  return errorResponse('We could not submit your quotation request. Please try again.', 500, origin)
}

function extractReference(req: Request): string {
  const url = new URL(req.url)
  const parts = url.pathname.split('/').filter(Boolean)
  const quotesIndex = parts.lastIndexOf('quotes')
  let raw = ''
  if (quotesIndex >= 0 && parts.length > quotesIndex + 1) {
    try {
      raw = decodeURIComponent(parts[quotesIndex + 1])
    } catch {
      raw = ''
    }
  }
  if (!raw) raw = url.searchParams.get('reference') || ''
  return raw.trim().toUpperCase()
}

serve(async (req) => {
  const origin = req.headers.get('origin')

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders(origin) })
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const supabaseServiceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!supabaseUrl || !supabaseServiceRoleKey) {
    return errorResponse('Quotation service is not configured on the server.', 500, origin)
  }

  const supabase = createClient(supabaseUrl, supabaseServiceRoleKey, {
    auth: { persistSession: false },
  })

  const ipHash = await sha256Hex(getClientIP(req))

  /* ----------------------------------------------------------------------- */
  /* POST: submit quotation request (or exact idempotent replay)             */
  /* ----------------------------------------------------------------------- */
  if (req.method === 'POST') {
    const contentType = (req.headers.get('content-type') || '').trim()
    if (!/^application\/json(?:\s*;|$)/i.test(contentType)) {
      return errorResponse('Unsupported content type. Use application/json.', 415, origin)
    }

    const idempotencyHeader = req.headers.get('idempotency-key')
    const idempotencyKey = clean(idempotencyHeader).toLowerCase()
    if (!isValidIdempotencyKey(idempotencyKey)) {
      return errorResponse('A valid Idempotency-Key UUID header is required.', 400, origin)
    }

    const rate = await checkRateLimit(supabase, 'quotation-submit', ipHash, SUBMIT_RATE_LIMIT)
    if (!rate.ok) return errorResponse(rate.message, rate.status, origin)

    let body: any
    try {
      const raw = await req.text()
      if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) {
        return errorResponse('Request body is too large.', 413, origin)
      }
      body = JSON.parse(raw)
    } catch {
      return errorResponse('Request body must be valid JSON.', 400, origin)
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return errorResponse('Request body must be a JSON object.', 400, origin)
    }

    const pricingResult = await fetchActivePricing(supabase)
    if (pricingResult.error || !pricingResult.pricing) {
      return errorResponse(
        'Quotation service is temporarily unavailable. Please try again shortly.',
        500,
        origin,
      )
    }
    const pricing = pricingResult.pricing

    const { fieldErrors, normalized } = validateSubmission(body, pricing)
    if (Object.keys(fieldErrors).length > 0) {
      return jsonBody(
        {
          error: 'Please review the highlighted information and try again.',
          fieldErrors,
        },
        422,
        origin,
      )
    }

    const { projectType, services, configs, details, customer, attachmentsInput } = normalized

    // Server-authoritative estimate. Client totals/estimates/pricing versions
    // are never read or trusted.
    const estimate = calculateEstimate({ services, configs }, pricing)

    const serviceRecords = estimate.services.map((serviceResult: any) => ({
      key: serviceResult.key,
      label: serviceResult.label,
      specifications: describeService(serviceResult.key, configs[serviceResult.key]),
      lineItems: serviceResult.lineItems,
      subtotal: serviceResult.subtotal,
      subtotalHigh: serviceResult.subtotalHigh,
      manualReviewRequired: Boolean(serviceResult.requiresReview),
      unquotedItems: serviceResult.unquotedItems,
      incompleteReasons: serviceResult.incompleteReasons,
      reviewNotes: serviceResult.reviewNotes,
    }))

    const attachmentClaims = []
    for (const item of attachmentsInput) {
      const id = clean(item.id).toLowerCase()
      const token = clean(item.token)
      const tokenHash = await sha256Hex(token)
      attachmentClaims.push({ id, tokenHash })
    }

    const fingerprint = await computeSubmissionFingerprint({
      projectType,
      services,
      configs,
      details,
      customer,
      attachments: attachmentsInput,
    })

    const mailConfig = resolveMailConfig(readMailEnv())

    const { data, error } = await supabase.rpc('submit_quotation_request', {
      p_idempotency_key: idempotencyKey,
      p_idempotency_fingerprint: fingerprint,
      p_project_type: projectType,
      p_configs: configs,
      p_details: details,
      p_customer: customer,
      p_services: serviceRecords,
      p_attachments: attachmentClaims,
      p_pricing_snapshot: pricing,
      p_pricing_version: pricing.version,
      p_estimate: estimate,
      p_internal_recipient: mailConfig.recipient,
      p_emails_configured: mailConfig.configured,
    })

    if (error) return handleRpcError(error, origin)
    if (!data || typeof data !== 'object') {
      console.error('[quotes] Submission RPC returned no response payload')
      return errorResponse('We could not submit your quotation request. Please try again.', 500, origin)
    }
    return jsonBody(data, 201, origin)
  }

  /* ----------------------------------------------------------------------- */
  /* GET: public non-PII confirmation lookup                                 */
  /* ----------------------------------------------------------------------- */
  if (req.method === 'GET') {
    const reference = extractReference(req)
    if (!REFERENCE_RE.test(reference)) {
      return errorResponse('Quotation request not found.', 404, origin)
    }

    const rate = await checkRateLimit(supabase, 'quotation-confirm', ipHash, CONFIRM_RATE_LIMIT)
    if (!rate.ok) return errorResponse(rate.message, rate.status, origin)

    const { data, error } = await supabase.rpc('get_public_quotation_confirmation', {
      p_reference: reference,
    })
    if (error) {
      logError('Confirmation lookup RPC failed', error)
      return errorResponse('We could not load that quotation request. Please try again shortly.', 500, origin)
    }
    if (!data) return errorResponse('Quotation request not found.', 404, origin)
    return jsonBody(data, 200, origin)
  }

  return errorResponse('Method not allowed.', 405, origin)
})
