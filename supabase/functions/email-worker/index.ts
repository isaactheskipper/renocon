// Renocon Project Builder — Email Outbox Worker Edge Function
//
// Private server-to-server endpoint scheduled periodically (see
// docs/STAGE2B_SCHEDULED_EMAIL.md). There is deliberately no browser CORS
// support. Every request must present the dedicated x-worker-secret header
// matching EMAIL_WORKER_SECRET.
//
// Worker flow:
//   1. Recover bounded expired processing leases.
//   2. Claim a bounded batch of due pending notifications (token + lease).
//   3. If SMTP is not configured, record truthful 'not_configured' rows —
//      quotations are already committed and never blocked or reversed.
//   4. Otherwise renew each lease, load the quotation snapshot, render the
//      email, send via SMTP with bounded timeouts, then complete/fail using
//      the same fencing token.
//
// Secrets, tokens and customer PII are never logged. Service-role access stays
// server-side only.

import { serve } from 'https://deno.land/std@0.177.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import nodemailer from 'npm:nodemailer@11.1.0'
import {
  buildQuotationNotificationMessage,
  resolveMailConfig,
  sanitizeEmailError,
  validateEdgeSmtpPort,
} from '../_shared/email-templates.js'

const WORKER_SECRET_ENV = 'EMAIL_WORKER_SECRET'
const WORKER_SECRET_HEADER = 'x-worker-secret'

const BATCH_LIMIT = 5
const RECOVER_LIMIT = 25
const CLAIM_LEASE_SECONDS = 90
const RENEW_LEASE_SECONDS = 120
// Bound total request work below the platform function timeout. Notifications
// claimed but not reached within this budget are left for lease recovery on a
// subsequent scheduled run.
const MAX_INVOCATION_MS = 45_000

const SMTP_CONNECTION_TIMEOUT_MS = 10_000
const SMTP_GREETING_TIMEOUT_MS = 10_000
const SMTP_SOCKET_TIMEOUT_MS = 15_000
const SMTP_SEND_TIMEOUT_MS = 20_000

function jsonBody(payload: unknown, status: number): Response {
  // No Access-Control-Allow-* headers: private server-to-server endpoint.
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  })
}

function errorResponse(message: string, status: number): Response {
  return jsonBody({ error: message }, status)
}

function logWorkerError(label: string, error: unknown) {
  const err = error && typeof error === 'object' ? (error as Record<string, unknown>) : {}
  const code = err.code ? String(err.code).slice(0, 40) : ''
  const message = sanitizeEmailError(error).slice(0, 200)
  console.error(`[email-worker] ${label}${code ? ` (${code})` : ''}: ${message}`)
}

// Constant-time comparison of fixed-length SHA-256 digests.
async function constantTimeEq(a: string, b: string): Promise<boolean> {
  const hashA = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(a))
  const hashB = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(b))
  const arrA = new Uint8Array(hashA)
  const arrB = new Uint8Array(hashB)
  let diff = 0
  for (let i = 0; i < arrA.length; i += 1) diff |= arrA[i] ^ arrB[i]
  return diff === 0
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

function createTransport(config: any) {
  const timeoutOptions = {
    connectionTimeout: SMTP_CONNECTION_TIMEOUT_MS,
    greetingTimeout: SMTP_GREETING_TIMEOUT_MS,
    socketTimeout: SMTP_SOCKET_TIMEOUT_MS,
  }

  if (config.smtpUrl) {
    const parsed = new URL(config.smtpUrl)
    if (parsed.protocol !== 'smtp:' && parsed.protocol !== 'smtps:') {
      throw new Error('Unsupported SMTP_URL protocol.')
    }
    const secure = parsed.protocol === 'smtps:'
    const port = Number(parsed.port) || (secure ? 465 : 587)
    validateEdgeSmtpPort(port)
    const auth = parsed.username
      ? {
          user: decodeURIComponent(parsed.username),
          pass: decodeURIComponent(parsed.password),
        }
      : undefined
    return nodemailer.createTransport({
      host: parsed.hostname,
      port,
      secure,
      ...(auth ? { auth } : {}),
      ...timeoutOptions,
    })
  }

  const auth = config.user ? { user: config.user, pass: config.pass } : undefined
  validateEdgeSmtpPort(config.port)
  return nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    ...(auth ? { auth } : {}),
    ...timeoutOptions,
  })
}

async function sendWithTimeout(transport: any, mail: any, timeoutMs: number) {
  let timerId: ReturnType<typeof setTimeout> | undefined
  try {
    const timeout = new Promise((_, reject) => {
      timerId = setTimeout(() => reject(new Error('SMTP send timed out.')), timeoutMs)
    })
    return await Promise.race([transport.sendMail(mail), timeout])
  } finally {
    if (timerId !== undefined) clearTimeout(timerId)
  }
}

async function failNotification(
  supabase: any,
  notificationId: string,
  leaseToken: string,
  reason: string,
  terminal = false,
  finalStatus = 'failed',
): Promise<string> {
  const { data, error } = await supabase.rpc('fail_email_notification', {
    p_notification_id: notificationId,
    p_lease_token: leaseToken,
    p_error: reason,
    p_terminal: terminal,
    p_final_status: finalStatus,
  })
  if (error) throw error
  const row = Array.isArray(data) ? data[0] : data
  return row?.outcome || 'error'
}

function bumpOutcome(summary: Record<string, number>, outcome: string) {
  switch (outcome) {
    case 'sent':
      summary.sent += 1
      break
    case 'retry':
      summary.retried += 1
      break
    case 'failed':
      summary.failed += 1
      break
    case 'not_configured':
      summary.not_configured += 1
      break
    case 'stale_lease':
      summary.stale += 1
      break
    default:
      summary.errors += 1
  }
}

async function loadQuotationRecord(supabase: any, requestId: string | null) {
  if (!requestId) return null
  const { data: request, error: requestError } = await supabase
    .from('quotation_requests')
    .select(
      'id, reference, project_type, pricing_version, specifications_json, estimate_json, created_at, customer_id',
    )
    .eq('id', requestId)
    .maybeSingle()
  if (requestError) throw requestError
  if (!request || !request.customer_id) return null

  const { data: customer, error: customerError } = await supabase
    .from('customers')
    .select('full_name, email, phone, company')
    .eq('id', request.customer_id)
    .maybeSingle()
  if (customerError) throw customerError
  if (!customer) return null

  const { data: serviceRows, error: servicesError } = await supabase
    .from('quotation_services')
    .select('service_key, label, specifications_json, line_items_json')
    .eq('request_id', requestId)
  if (servicesError) throw servicesError

  const { data: attachmentRows, error: attachmentsError } = await supabase
    .from('quotation_attachments')
    .select('original_name, kind, size_bytes')
    .eq('request_id', requestId)
    .eq('status', 'attached')
  if (attachmentsError) throw attachmentsError

  const specs =
    request.specifications_json && typeof request.specifications_json === 'object'
      ? request.specifications_json
      : {}
  const details = specs.details && typeof specs.details === 'object' ? specs.details : {}
  const estimate =
    request.estimate_json && typeof request.estimate_json === 'object' ? request.estimate_json : {}

  const serviceKeyOrder = Array.isArray(specs.services) ? specs.services : []
  const rows = Array.isArray(serviceRows) ? serviceRows : []
  const rowByKey = new Map(rows.map((row: any) => [row.service_key, row]))
  const estimateServices = Array.isArray(estimate.services) ? estimate.services : []
  const estimateByKey = new Map(estimateServices.map((service: any) => [service.key, service]))

  const orderedKeys: string[] = []
  for (const key of [...serviceKeyOrder, ...rows.map((row: any) => row.service_key)]) {
    if (typeof key === 'string' && key && !orderedKeys.includes(key)) orderedKeys.push(key)
  }

  const services = orderedKeys
    .map((key) => {
      const row: any = rowByKey.get(key)
      const estimateService: any = estimateByKey.get(key)
      if (!row && !estimateService) return null
      return {
        key,
        label: row?.label || estimateService?.label || key,
        specifications: Array.isArray(row?.specifications_json) ? row.specifications_json : [],
        lineItems: Array.isArray(row?.line_items_json)
          ? row.line_items_json
          : Array.isArray(estimateService?.lineItems)
            ? estimateService.lineItems
            : [],
        unquotedItems: Array.isArray(estimateService?.unquotedItems)
          ? estimateService.unquotedItems
          : [],
        incompleteReasons: Array.isArray(estimateService?.incompleteReasons)
          ? estimateService.incompleteReasons
          : [],
        reviewNotes: Array.isArray(estimateService?.reviewNotes) ? estimateService.reviewNotes : [],
      }
    })
    .filter(Boolean)

  return {
    id: request.id,
    reference: request.reference,
    createdAt: request.created_at,
    projectType: request.project_type,
    pricingVersion: request.pricing_version,
    details: {
      location: details.location || '',
      address: details.address || '',
      budget: details.budget || '',
      notes: details.notes || '',
    },
    customer: {
      fullName: customer.full_name || '',
      email: customer.email || '',
      phone: customer.phone || '',
      company: customer.company || '',
    },
    services,
    estimate,
    attachments: (Array.isArray(attachmentRows) ? attachmentRows : []).map((file: any) => ({
      original_name: file.original_name,
      kind: file.kind || '',
      size_bytes: Number(file.size_bytes) || 0,
    })),
  }
}

serve(async (req) => {
  if (req.method !== 'POST') {
    return errorResponse('Method not allowed.', 405)
  }

  const workerSecret = Deno.env.get(WORKER_SECRET_ENV)
  if (!workerSecret) {
    return errorResponse('Email worker is not configured on the server.', 500)
  }
  const providedSecret = req.headers.get(WORKER_SECRET_HEADER) || ''
  if (!(await constantTimeEq(providedSecret, workerSecret))) {
    return errorResponse('Unauthorized.', 401)
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const supabaseServiceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!supabaseUrl || !supabaseServiceRoleKey) {
    return errorResponse('Email worker is not configured on the server.', 500)
  }

  const supabase = createClient(supabaseUrl, supabaseServiceRoleKey, {
    auth: { persistSession: false },
  })

  const invocationStartedAt = Date.now()
  const summary = {
    sent: 0,
    retried: 0,
    failed: 0,
    not_configured: 0,
    stale: 0,
    deferred: 0,
    errors: 0,
  }

  let recovered = 0
  const { data: recoveredData, error: recoverError } = await supabase.rpc(
    'recover_expired_email_leases',
    { p_limit: RECOVER_LIMIT },
  )
  if (recoverError) {
    logWorkerError('Expired lease recovery failed', recoverError)
  } else if (typeof recoveredData === 'number') {
    recovered = recoveredData
  }

  const { data: claimedData, error: claimError } = await supabase.rpc('claim_email_notifications', {
    p_limit: BATCH_LIMIT,
    p_lease_seconds: CLAIM_LEASE_SECONDS,
  })
  if (claimError) {
    logWorkerError('Claiming notifications failed', claimError)
    return errorResponse('Email worker could not claim notifications.', 500)
  }

  const claimed = Array.isArray(claimedData) ? claimedData : []
  if (claimed.length === 0) {
    return jsonBody({ ok: true, recovered, claimed: 0, ...summary }, 200)
  }

  const mailConfig = resolveMailConfig(readMailEnv())

  // Missing SMTP configuration: record truthful not_configured statuses so
  // rows do not retry forever. Quotation records are already committed.
  if (!mailConfig.configured) {
    const reason = `Email delivery is not configured. Missing: ${mailConfig.missing.join(', ')}.`
    for (const notification of claimed) {
      try {
        const outcome = await failNotification(
          supabase,
          notification.notification_id,
          notification.lease_token,
          reason,
          true,
          'not_configured',
        )
        bumpOutcome(summary, outcome)
      } catch (error) {
        logWorkerError('Recording not_configured notification failed', error)
        summary.errors += 1
      }
    }
    return jsonBody({ ok: true, recovered, claimed: claimed.length, ...summary }, 200)
  }

  let transport: any = null
  let transportError: string | null = null
  try {
    transport = createTransport(mailConfig)
  } catch (error) {
    transportError = sanitizeEmailError(error)
    logWorkerError('Email transport initialization failed', error)
  }

  if (!transport) {
    for (const notification of claimed) {
      try {
        const outcome = await failNotification(
          supabase,
          notification.notification_id,
          notification.lease_token,
          `Email transport could not be initialized: ${transportError}`,
          false,
          'failed',
        )
        bumpOutcome(summary, outcome)
      } catch (error) {
        logWorkerError('Recording transport failure failed', error)
        summary.errors += 1
      }
    }
    return jsonBody({ ok: true, recovered, claimed: claimed.length, ...summary }, 200)
  }

  try {
  for (const notification of claimed) {
    // Leave enough of the invocation budget for one bounded SMTP attempt so a
    // started send cannot run past the function timeout and lose its outcome.
    if (Date.now() - invocationStartedAt > MAX_INVOCATION_MS - SMTP_SEND_TIMEOUT_MS) {
      // Stop before starting more work. Unprocessed rows remain leased and
      // are safely recovered once their lease expires.
      summary.deferred += 1
      continue
    }
    const notificationId = notification.notification_id
    const leaseToken = notification.lease_token
    if (!notificationId || !leaseToken) {
      summary.errors += 1
      continue
    }

    // Renew the lease before attempting delivery; a stale worker that lost
    // its lease cannot complete or fail the notification afterwards.
    const { data: renewed, error: renewError } = await supabase.rpc(
      'renew_email_notification_lease',
      {
        p_notification_id: notificationId,
        p_lease_token: leaseToken,
        p_lease_seconds: RENEW_LEASE_SECONDS,
      },
    )
    if (renewError) {
      logWorkerError('Lease renewal failed', renewError)
      summary.errors += 1
      continue
    }
    if (renewed !== true) {
      summary.stale += 1
      continue
    }

    let record: any = null
    try {
      record = await loadQuotationRecord(supabase, notification.request_id)
    } catch (error) {
      logWorkerError('Loading quotation data failed', error)
    }

    if (!record) {
      try {
        const outcome = await failNotification(
          supabase,
          notificationId,
          leaseToken,
          'Quotation request data is unavailable for this notification.',
          false,
          'failed',
        )
        bumpOutcome(summary, outcome)
      } catch (error) {
        logWorkerError('Recording missing quotation data failure', error)
        summary.errors += 1
      }
      continue
    }

    const message = buildQuotationNotificationMessage(
      record,
      notification.kind,
      mailConfig,
      { subject: notification.subject || undefined },
    )

    if (!message) {
      try {
        const outcome = await failNotification(
          supabase,
          notificationId,
          leaseToken,
          'Unsupported notification kind.',
          true,
          'failed',
        )
        bumpOutcome(summary, outcome)
      } catch (error) {
        logWorkerError('Recording unsupported notification failure', error)
        summary.errors += 1
      }
      continue
    }

    try {
      const info = await sendWithTimeout(
        transport,
        {
          from: mailConfig.from,
          to: notification.recipient || message.recipient,
          replyTo: message.replyTo,
          subject: message.subject,
          text: message.text,
          html: message.html,
        },
        SMTP_SEND_TIMEOUT_MS,
      )

      const { data: completed, error: completeError } = await supabase.rpc(
        'complete_email_notification',
        {
          p_notification_id: notificationId,
          p_lease_token: leaseToken,
          p_message_id: String(info?.messageId || ''),
        },
      )
      if (completeError) {
        logWorkerError('Completing notification failed', completeError)
        summary.errors += 1
        continue
      }
      if (completed === true) summary.sent += 1
      else summary.stale += 1
    } catch (error) {
      const safeError = sanitizeEmailError(error)
      try {
        const outcome = await failNotification(
          supabase,
          notificationId,
          leaseToken,
          safeError,
          false,
          'failed',
        )
        bumpOutcome(summary, outcome)
      } catch (failError) {
        logWorkerError('Recording delivery failure failed', failError)
        summary.errors += 1
      }
    }
  }
  } finally {
    try {
      transport.close?.()
    } catch {
      // Ignore transport shutdown errors.
    }
  }

  return jsonBody({ ok: true, recovered, claimed: claimed.length, ...summary }, 200)
})
