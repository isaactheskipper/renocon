// Client helpers for the Project Builder API and session persistence.
// Totals shown in the browser are indicative only — the server always
// recalculates prices from validated specifications and the active pricing
// configuration.

import {
  computeSubmissionFingerprint,
  isValidIdempotencyKey,
  isValidPayloadFingerprint,
} from '../../shared/quote-canonical.js'

const API_BASE = '/api'

export const QUOTATION_ATTEMPT_STORAGE_KEY = 'renocon:builder-quote-attempt:v1'

export class ApiError extends Error {
  constructor(
    message,
    { status = 0, fieldErrors = null, details = null, code = null } = {},
  ) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.fieldErrors = fieldErrors
    this.details = details
    this.code = code
  }
}

// Stage 2B production cutover safeguard: Supabase quotation submission and
// confirmation lookup stay disabled unless explicitly opted in at build time.
// The existing Node `/api/builder/quotes` route remains the default.
export function isSupabaseQuotesEnabled(env) {
  const value = env
    ? env.VITE_SUPABASE_QUOTES_ENABLED
    : import.meta.env?.VITE_SUPABASE_QUOTES_ENABLED
  return value === 'true'
}

function defaultSessionStorage() {
  try {
    return globalThis.sessionStorage || null
  } catch {
    return null
  }
}

function createUuid() {
  const cryptoApi = globalThis.crypto
  if (cryptoApi?.randomUUID) return cryptoApi.randomUUID()
  const bytes = new Uint8Array(16)
  cryptoApi.getRandomValues(bytes)
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

function readAttempt(storage) {
  try {
    const raw = storage?.getItem?.(QUOTATION_ATTEMPT_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return null
    if (
      !isValidIdempotencyKey(parsed.idempotencyKey) ||
      !isValidPayloadFingerprint(parsed.fingerprint)
    ) {
      return null
    }
    return {
      idempotencyKey: parsed.idempotencyKey.toLowerCase(),
      fingerprint: parsed.fingerprint,
    }
  } catch {
    return null
  }
}

function writeAttempt(storage, attempt) {
  try {
    storage?.setItem?.(QUOTATION_ATTEMPT_STORAGE_KEY, JSON.stringify(attempt))
  } catch {
    // Session storage can be unavailable; the attempt still works in memory
    // for the next call via the returned value.
  }
}

export function clearQuotationSubmissionAttempt(storage = defaultSessionStorage()) {
  try {
    storage?.removeItem?.(QUOTATION_ATTEMPT_STORAGE_KEY)
  } catch {
    // Ignore storage failures.
  }
}

// Reuses the persistent UUID for unchanged payload retries; generates a new
// one whenever the canonical payload changes. Raw upload tokens, headers and
// client-supplied totals/pricing versions never affect the fingerprint.
export async function prepareQuotationSubmissionAttempt(
  payload,
  { storage = defaultSessionStorage() } = {},
) {
  const fingerprint = await computeSubmissionFingerprint(payload)
  const existing = readAttempt(storage)
  if (existing && existing.fingerprint === fingerprint) {
    return { idempotencyKey: existing.idempotencyKey, fingerprint, reused: true }
  }
  const idempotencyKey = createUuid()
  writeAttempt(storage, { idempotencyKey, fingerprint })
  return { idempotencyKey, fingerprint, reused: false }
}

export async function apiRequest(path, { method = 'GET', body, headers = {}, signal } = {}) {
  let response
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      credentials: 'same-origin',
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    })
  } catch (error) {
    if (error?.name === 'AbortError') throw error
    throw new ApiError('We could not reach the Renocon server. Please check your connection and try again.', {
      status: 0,
    })
  }

  const contentType = response.headers.get('content-type') || ''
  const isJson = contentType.includes('application/json')
  let payload = null
  if (isJson) {
    try {
      payload = await response.json()
    } catch {
      payload = null
    }
  }

  if (!response.ok) {
    throw new ApiError(payload?.error || `Request failed (${response.status}). Please try again.`, {
      status: response.status,
      fieldErrors: payload?.fieldErrors || null,
      details: payload?.details || null,
    })
  }
  return payload
}

export async function fetchBuilderConfig({ supabaseUrl, supabaseAnonKey } = {}) {
  const url = supabaseUrl || import.meta.env?.VITE_SUPABASE_URL
  const key = supabaseAnonKey || import.meta.env?.VITE_SUPABASE_ANON_KEY

  if (!url || !key) {
    throw new ApiError(
      'Pricing service is not configured. Missing Supabase environment variables.',
      { status: 0 },
    )
  }

  try {
    const response = await fetch(`${url}/functions/v1/pricing-config`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        apikey: key,
      },
    })

    const contentType = response.headers.get('content-type') || ''
    let payload = null
    if (contentType.includes('application/json')) {
      try {
        payload = await response.json()
      } catch {
        payload = null
      }
    }

    if (!response.ok) {
      throw new ApiError(
        payload?.error || `Request failed (${response.status}). Please try again.`,
        {
          status: response.status,
          fieldErrors: payload?.fieldErrors || null,
          details: payload?.details || null,
        },
      )
    }
    return payload
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw new ApiError(
      'We could not reach the Renocon server. Please check your connection and try again.',
      { status: 0 },
    )
  }
}

export function fetchPricingConfig() {
  return apiRequest('/admin/pricing')
}

export async function uploadFile(file, { supabaseUrl, supabaseAnonKey, onProgress } = {}) {
  const url = supabaseUrl || import.meta.env?.VITE_SUPABASE_URL
  const key = supabaseAnonKey || import.meta.env?.VITE_SUPABASE_ANON_KEY

  if (!url || !key) {
    throw new ApiError(
      'Upload service is not configured. Missing Supabase environment variables.',
      { status: 0 },
    )
  }

  try {
    const formData = new FormData()
    formData.append('file', file)

    const response = await fetch(`${url}/functions/v1/uploads`, {
      method: 'POST',
      headers: {
        apikey: key,
      },
      body: formData,
    })

    const contentType = response.headers.get('content-type') || ''
    let payload = null
    if (contentType.includes('application/json')) {
      try {
        payload = await response.json()
      } catch {
        payload = null
      }
    }

    if (!response.ok) {
      throw new ApiError(
        payload?.error || `Request failed (${response.status}). Please try again.`,
        { status: response.status },
      )
    }

    if (onProgress) onProgress(100)
    return payload.file
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw new ApiError(
      'We could not reach the Renocon server. Please check your connection and try again.',
      { status: 0 },
    )
  }
}

export function deleteUpload(id, token, { supabaseUrl, supabaseAnonKey } = {}) {
  const url = supabaseUrl || import.meta.env?.VITE_SUPABASE_URL
  const key = supabaseAnonKey || import.meta.env?.VITE_SUPABASE_ANON_KEY

  if (!url || !key) {
    return Promise.reject(
      new ApiError(
        'Upload service is not configured. Missing Supabase environment variables.',
        { status: 0 },
      ),
    )
  }

  return fetch(`${url}/functions/v1/uploads/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: {
      apikey: key,
      'X-Upload-Token': token,
    },
  }).then(async (response) => {
    const contentType = response.headers.get('content-type') || ''
    let payload = null
    if (contentType.includes('application/json')) {
      try {
        payload = await response.json()
      } catch {
        payload = null
      }
    }

    if (!response.ok) {
      throw new ApiError(
        payload?.error || `Request failed (${response.status}). Please try again.`,
        { status: response.status },
      )
    }
    return payload
  }).catch((error) => {
    if (error instanceof ApiError) throw error
    throw new ApiError(
      'We could not reach the Renocon server. Please check your connection and try again.',
      { status: 0 },
    )
  })
}

async function parseJsonResponse(response) {
  const contentType = response.headers?.get?.('content-type') || ''
  if (!contentType.includes('application/json')) return null
  try {
    return await response.json()
  } catch {
    return null
  }
}

export async function submitQuotation(
  payload,
  {
    enabled,
    env,
    storage = defaultSessionStorage(),
    supabaseUrl,
    supabaseAnonKey,
    fetchImpl = globalThis.fetch,
  } = {},
) {
  const useSupabase = enabled !== undefined ? Boolean(enabled) : isSupabaseQuotesEnabled(env)
  if (!useSupabase) {
    return apiRequest('/builder/quotes', { method: 'POST', body: payload })
  }

  const url = supabaseUrl || import.meta.env?.VITE_SUPABASE_URL
  const key = supabaseAnonKey || import.meta.env?.VITE_SUPABASE_ANON_KEY
  if (!url || !key) {
    throw new ApiError(
      'Quotation service is not configured. Missing Supabase environment variables.',
      { status: 0 },
    )
  }

  const attempt = await prepareQuotationSubmissionAttempt(payload, { storage })

  let response
  try {
    response = await fetchImpl(`${url}/functions/v1/quotes`, {
      method: 'POST',
      headers: {
        apikey: key,
        'Content-Type': 'application/json',
        'Idempotency-Key': attempt.idempotencyKey,
      },
      body: JSON.stringify(payload),
    })
  } catch {
    // Keep the same attempt key so an unchanged retry is idempotent.
    throw new ApiError(
      'We could not reach the Renocon server. Please check your connection and try again.',
      { status: 0 },
    )
  }

  const payloadResponse = await parseJsonResponse(response)
  if (!response.ok) {
    let code = payloadResponse?.code || null
    if (response.status === 409) {
      // Never reuse a key the server rejected as conflicting with another
      // payload. Rotate it now so the next click gets a fresh key.
      if (!code) code = 'IDEMPOTENCY_KEY_PAYLOAD_MISMATCH'
      writeAttempt(storage, {
        idempotencyKey: createUuid(),
        fingerprint: attempt.fingerprint,
      })
    }
    // 429 and generic failures retain the same attempt key for safe retries.
    throw new ApiError(
      payloadResponse?.error || `Request failed (${response.status}). Please try again.`,
      {
        status: response.status,
        fieldErrors: payloadResponse?.fieldErrors || null,
        details: payloadResponse?.details || null,
        code,
      },
    )
  }

  clearQuotationSubmissionAttempt(storage)
  return payloadResponse
}

export async function fetchConfirmation(
  reference,
  {
    enabled,
    env,
    supabaseUrl,
    supabaseAnonKey,
    fetchImpl = globalThis.fetch,
  } = {},
) {
  const useSupabase = enabled !== undefined ? Boolean(enabled) : isSupabaseQuotesEnabled(env)
  if (!useSupabase) {
    return apiRequest(`/builder/quotes/${encodeURIComponent(reference)}`)
  }

  const url = supabaseUrl || import.meta.env?.VITE_SUPABASE_URL
  const key = supabaseAnonKey || import.meta.env?.VITE_SUPABASE_ANON_KEY
  if (!url || !key) {
    throw new ApiError(
      'Quotation service is not configured. Missing Supabase environment variables.',
      { status: 0 },
    )
  }

  let response
  try {
    response = await fetchImpl(
      `${url}/functions/v1/quotes/${encodeURIComponent(reference)}`,
      {
        method: 'GET',
        headers: {
          apikey: key,
        },
      },
    )
  } catch {
    throw new ApiError(
      'We could not reach the Renocon server. Please check your connection and try again.',
      { status: 0 },
    )
  }

  const payload = await parseJsonResponse(response)
  if (!response.ok) {
    throw new ApiError(
      payload?.error || `Request failed (${response.status}). Please try again.`,
      { status: response.status, details: payload?.details || null, code: payload?.code || null },
    )
  }
  return payload
}

/* ----------------------------------------------------------------------- */
/* Session-scoped persistence (no customer data leaves this browser)       */
/* ----------------------------------------------------------------------- */

export const DRAFT_KEY = 'renocon:builder-draft:v1'

export function loadDraft() {
  try {
    const raw = window.sessionStorage.getItem(DRAFT_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || !parsed.state) return null
    return parsed
  } catch {
    return null
  }
}

export function saveDraft(draft) {
  try {
    window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft))
  } catch {
    // Storage may be unavailable (private mode / quota) — the wizard still works.
  }
}

export function clearDraft() {
  try {
    window.sessionStorage.removeItem(DRAFT_KEY)
  } catch {
    // Ignore.
  }
}

export function storeConfirmation(reference, payload) {
  try {
    window.sessionStorage.setItem(`renocon:quote:${reference}`, JSON.stringify(payload))
  } catch {
    // Ignore.
  }
}

export function readConfirmation(reference) {
  try {
    const raw = window.sessionStorage.getItem(`renocon:quote:${reference}`)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}
