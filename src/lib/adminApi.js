import { ApiError } from './builderApi'
import { supabase } from './supabaseClient'

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY

export async function adminRequest(path, { method = 'GET', body } = {}) {
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession()
  const token = sessionData?.session?.access_token

  if (sessionError || !token) {
    throw new ApiError('Your session has expired. Please sign in again.', {
      status: 401,
    })
  }

  const response = await fetch(
    `${SUPABASE_URL}/functions/v1/admin${path.startsWith('/') ? path : `/${path}`}`,
    {
      method,
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    },
  )

  let payload = {}
  try {
    payload = await response.json()
  } catch {
    payload = {}
  }

  if (!response.ok) {
    throw new ApiError(payload.error || 'The admin request could not be completed.', {
      status: response.status,
      details: payload.details ?? null,
      code: payload.code ?? null,
    })
  }

  return payload
}
