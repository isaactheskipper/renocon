// Client helpers for the Project Builder API and session persistence.
// Totals shown in the browser are indicative only — the server always
// recalculates prices from validated specifications and the active pricing
// configuration.

const API_BASE = '/api'

export class ApiError extends Error {
  constructor(message, { status = 0, fieldErrors = null, details = null } = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.fieldErrors = fieldErrors
    this.details = details
  }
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

export function submitQuotation(payload) {
  return apiRequest('/builder/quotes', { method: 'POST', body: payload })
}

export function fetchConfirmation(reference) {
  return apiRequest(`/builder/quotes/${encodeURIComponent(reference)}`)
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
