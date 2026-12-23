// Renocon Project Builder — Pricing Configuration Edge Function
//
// Retrieves the active public pricing configuration from Supabase.
//
// Stage 1 of Supabase migration: pricing retrieval only.
// Does NOT implement quotation submission, uploads, authentication, or admin.
//
// CORS: allows GitHub Pages production origin and local Vite dev origin.
// Auth: the Edge Function uses the Supabase publishable (anon) key, so the
// existing RLS policy `pricing_configs_read` restricts reads to active
// configurations (is_active = true OR is_staff()). Inactive versions are
// never returned to anonymous clients.
// Secrets: SUPABASE_ANON_KEY is read server-side only; never returned to
// the client. No service-role key is used or required.

import { serve } from 'https://deno.land/std@0.177.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

// Production GitHub Pages origin + local Vite dev origin.
// No wildcard — only explicitly allowed origins are reflected back.
const ALLOWED_ORIGINS = [
  'https://isaactheskipper.github.io',
  'http://localhost:5173',
]

// Mirrored from shared/builder-schema.js LIMITS and server/index.mjs acceptedTypes.
// Kept in sync with the existing Node backend contract.
const LIMITS = {
  maxFiles: 8,
  maxFileSizeMb: 10,
}

const ACCEPTED_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]

function corsHeaders(origin: string | null): Record<string, string> {
  const allowOrigin = origin && ALLOWED_ORIGINS.includes(origin) ? origin : ''
  return {
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Origin': allowOrigin,
  }
}

function jsonBody(payload: unknown, status: number, origin: string | null): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...corsHeaders(origin),
    },
  })
}

function errorResponse(message: string, status: number, origin: string | null): Response {
  return jsonBody({ error: message }, status, origin)
}

// Very light structural validation of the retrieved pricing config.
// The full validation/normalisation logic lives in shared/pricing-config.js and
// is applied on the frontend when calculateEstimate() consumes the config.
// Here we only reject clearly malformed payloads so a corrupt DB row cannot
// break the frontend.
function isPricingConfigShape(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const cfg = value as Record<string, unknown>
  return (
    typeof cfg.version === 'string' &&
    cfg.version.trim().length > 0 &&
    typeof cfg.currency === 'string' &&
    typeof cfg.status === 'string' &&
    cfg.services !== null &&
    typeof cfg.services === 'object' &&
    !Array.isArray(cfg.services)
  )
}

serve(async (req) => {
  const origin = req.headers.get('origin')

  // CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders(origin) })
  }

  if (req.method !== 'GET') {
    return errorResponse('Method not allowed.', 405, origin)
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')

  if (!supabaseUrl || !supabaseAnonKey) {
    return errorResponse(
      'Pricing service is not configured on the server.',
      500,
      origin,
    )
  }

  try {
    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: false },
    })

    const { data, error } = await supabase
      .from('pricing_configs')
      .select('version, status, config_json, is_active')
      .eq('is_active', true)

    if (error) {
      console.error('[pricing-config] Supabase error:', error.message)
      return errorResponse(
        'Unable to retrieve pricing configuration.',
        500,
        origin,
      )
    }

    if (!data || data.length === 0) {
      return errorResponse(
        'No active pricing configuration found.',
        404,
        origin,
      )
    }

    if (data.length > 1) {
      console.error(
        '[pricing-config] Multiple active pricing configurations found',
      )
      return errorResponse(
        'Pricing configuration is ambiguous — multiple active versions.',
        500,
        origin,
      )
    }

    const row = data[0]

    let config: unknown
    try {
      config =
        typeof row.config_json === 'string'
          ? JSON.parse(row.config_json)
          : row.config_json
    } catch {
      return errorResponse('Pricing configuration is malformed.', 500, origin)
    }

    if (!isPricingConfigShape(config)) {
      return errorResponse('Pricing configuration is malformed.', 500, origin)
    }

    // emailConfigured cannot be determined in Stage 1: SMTP configuration
    // lives in the existing Node backend (.env SMTP_* variables). The Edge
    // Function has no access to those. Returning false is the safe compatible
    // value — it matches the "not_configured" behaviour and means no email
    // delivery is promised. The frontend treats this the same as before.
    const emailConfigured = false

    const response = {
      pricing: config,
      pricingVersion: config.version,
      pricingStatus: config.status,
      limits: LIMITS,
      acceptedTypes: ACCEPTED_TYPES,
      emailConfigured,
    }

    return jsonBody(response, 200, origin)
  } catch (err) {
    console.error('[pricing-config] Unexpected error:', err)
    return errorResponse(
      'Unable to retrieve pricing configuration.',
      500,
      origin,
    )
  }
})
