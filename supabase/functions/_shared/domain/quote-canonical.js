// Canonical Project Builder submission projection and fingerprint helpers.
//
// Shared by the browser (to tie an idempotency key to an unchanged payload),
// the Supabase Edge Function (to calculate the stored SHA-256 payload
// fingerprint) and Node tests. Pure and deterministic: no timestamps, client
// totals, pricing versions, upload tokens, headers, IP addresses or
// idempotency keys.

import { SERVICE_KEYS } from './builder-schema.js'
import { sanitiseServiceConfig } from './builder-sanitize.js'

export const PAYLOAD_FINGERPRINT_RE = /^[0-9a-f]{64}$/

const clean = (value) => String(value ?? '').trim()

export function buildCanonicalSubmissionPayload({
  projectType,
  services,
  configs,
  details,
  customer,
  attachments,
} = {}) {
  const orderedServices = Array.isArray(services)
    ? [...new Set(services.map((key) => clean(key)).filter(Boolean))].sort()
    : []

  const serviceConfigs = {}
  for (const key of orderedServices) {
    // Only known services contribute config fields. Unknown keys remain part
    // of the service list so invalid payloads still get a deterministic value.
    serviceConfigs[key] = SERVICE_KEYS.includes(key) ? sanitiseServiceConfig(key, configs?.[key]) : {}
  }

  const attachmentIds = []
  const seenAttachments = new Set()
  for (const item of Array.isArray(attachments) ? attachments : []) {
    const id = clean(typeof item === 'string' ? item : item?.id).toLowerCase()
    if (!id || seenAttachments.has(id)) continue
    seenAttachments.add(id)
    attachmentIds.push(id)
  }
  attachmentIds.sort()

  return {
    attachments: attachmentIds,
    configs: serviceConfigs,
    customer: {
      company: clean(customer?.company),
      email: clean(customer?.email).toLowerCase(),
      name: clean(customer?.name),
      phone: clean(customer?.phone),
    },
    details: {
      address: clean(details?.address),
      budget: clean(details?.budget),
      location: clean(details?.location),
      notes: clean(details?.notes),
    },
    projectType: clean(projectType).toLowerCase(),
    services: orderedServices,
  }
}

export function stableStringify(value) {
  if (value === null || value === undefined) return 'null'
  if (typeof value === 'number') return Number.isFinite(value) ? JSON.stringify(value) : 'null'
  if (typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value)
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(',')}]`
  }
  if (typeof value === 'object') {
    const keys = Object.keys(value)
      .filter((key) => value[key] !== undefined)
      .sort()
    return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`
  }
  return 'null'
}

export async function sha256Hex(value) {
  const bytes = new TextEncoder().encode(String(value))
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

export async function computeSubmissionFingerprint(input) {
  const canonical = buildCanonicalSubmissionPayload(input)
  return sha256Hex(stableStringify(canonical))
}

export function isValidPayloadFingerprint(value) {
  return typeof value === 'string' && PAYLOAD_FINGERPRINT_RE.test(value)
}

export function isValidIdempotencyKey(value) {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value.trim())
  )
}
