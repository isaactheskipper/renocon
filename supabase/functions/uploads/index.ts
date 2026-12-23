// Renocon Project Builder — Attachment Upload Edge Function
//
// Handles secure file uploads and pending-upload removal via Supabase Edge Functions
// and private Supabase Storage.
//
// Stage 2A of Supabase migration: attachment uploads and removal only.
// Does NOT implement quotation submission, authentication, admin functionality,
// or email.
//
// CORS: allows GitHub Pages production origin and local Vite dev origin.
// Auth: the Edge Function uses the Supabase service-role key for Storage and
// database operations. The frontend authenticates via the public anon key
// (apikey header), which Supabase's platform validates before the function runs.
// Secrets: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are read server-side only;
// never returned to the client.

import { serve } from 'https://deno.land/std@0.177.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import {
  isNotFoundError,
  sanitizeError,
} from '../_shared/storage-helpers.js'

// Production GitHub Pages origin + local Vite dev origin.
// No wildcard — only explicitly allowed origins are reflected back.
const ALLOWED_ORIGINS = [
  'https://isaactheskipper.github.io',
  'http://localhost:5173',
]

const MAX_FILE_SIZE_MB = 10
const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

// Attachment statuses used in the deletion path.
// 'deleting' is a transient state used to coordinate with quotation submission:
// an attachment in 'deleting' state must not be attached to a quotation,
// and a quotation submission must not attach an attachment in 'deleting' state.
const ATTACHMENT_STATUS_PENDING = 'pending'
const ATTACHMENT_STATUS_DELETING = 'deleting'
const ATTACHMENT_STATUS_ATTACHED = 'attached'

function corsHeaders(origin: string | null): Record<string, string> {
  const allowOrigin = origin && ALLOWED_ORIGINS.includes(origin) ? origin : ''
  return {
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-upload-token',
    'Access-Control-Allow-Methods': 'POST, DELETE, OPTIONS',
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

function detectFileType(buffer: Uint8Array): { kind: string; mime: string; ext: string } | null {
  if (buffer.length < 5) return null

  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { kind: 'image', mime: 'image/jpeg', ext: '.jpg' }
  }
  if (buffer.length >= 8 && PNG_SIGNATURE.every((byte, index) => buffer[index] === byte)) {
    return { kind: 'image', mime: 'image/png', ext: '.png' }
  }
  if (
    buffer.length >= 12 &&
    new TextDecoder().decode(buffer.slice(0, 4)) === 'RIFF' &&
    new TextDecoder().decode(buffer.slice(8, 12)) === 'WEBP'
  ) {
    return { kind: 'image', mime: 'image/webp', ext: '.webp' }
  }
  if (new TextDecoder().decode(buffer.slice(0, 5)) === '%PDF-') {
    return { kind: 'pdf', mime: 'application/pdf', ext: '.pdf' }
  }
  return null
}

function sanitiseOriginalName(name: string): string {
  const base = name.split('/').pop().split('\\').pop()
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[\\/]/g, '-')
    .trim()
  return (base || 'upload').slice(0, 180)
}

// --- Client-IP extraction ---
//
// Supabase Edge Functions run behind Cloudflare. The trustworthy client IP is
// cf-connecting-ip, which is set by Cloudflare and cannot be forged by the
// client. x-forwarded-for is client-supplied and MUST NOT be trusted.
//
// If neither header is available, we fall back to hashing the literal string
// "unknown". All unknown clients share the same rate-limit bucket, which is
// a documented limitation: a single unknown client cannot exhaust the rate
// limit for others, but a single unknown client is also limited to 80
// requests per 15 minutes. This is acceptable because unknown clients
// typically arise only from misconfigured proxies or direct IP access.
function getClientIP(req: Request): string {
  const cfConnectingIP = req.headers.get('cf-connecting-ip')
  if (cfConnectingIP && /^[0-9a-fA-F:.]+$/.test(cfConnectingIP.trim())) {
    return cfConnectingIP.trim()
  }
  return 'unknown'
}

async function hashSHA256(data: Uint8Array): Promise<string> {
  const hashBuffer = await crypto.subtle.digest('SHA-256', data)
  const hashArray = Array.from(new Uint8Array(hashBuffer))
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('')
}

function base64urlEncode(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  let base64 = btoa(binary)
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

// UUID v4 validation. Rejects malformed IDs before any database access.
function isValidUuid(value: string): boolean {
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
  return uuidRegex.test(value)
}

serve(async (req) => {
  const origin = req.headers.get('origin')

  // CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders(origin) })
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const supabaseServiceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')

  if (!supabaseUrl || !supabaseServiceRoleKey) {
    return errorResponse('Upload service is not configured on the server.', 500, origin)
  }

  const supabase = createClient(supabaseUrl, supabaseServiceRoleKey, {
    auth: { persistSession: false },
  })

  // ---- Rate limiting (persistent, concurrency-safe via PostgreSQL RPC) ----
  const clientIP = getClientIP(req)
  const ipHash = await hashSHA256(new TextEncoder().encode(clientIP))

  try {
    const { data: rateCount, error: rateError } = await supabase
      .rpc('check_upload_rate_limit', { p_ip_hash: ipHash })

    if (rateError) {
      console.error('[uploads] Rate limit check failed:', rateError.message)
      return errorResponse('Unable to process request.', 500, origin)
    }

    if (typeof rateCount === 'number' && rateCount > 80) {
      return errorResponse('Too many uploads. Please wait a few minutes and try again.', 429, origin)
    }
  } catch (err) {
    console.error('[uploads] Rate limit check error:', String(err))
    return errorResponse('Unable to process request.', 500, origin)
  }

  // ---- POST: Upload ----
  if (req.method === 'POST') {
    try {
      const formData = await req.formData()
      const file = formData.get('file') as File | null

      if (!file) {
        return errorResponse('No file was provided.', 400, origin)
      }

      if (file.size <= 0) {
        return errorResponse('The uploaded file is empty.', 400, origin)
      }

      if (file.size > MAX_FILE_SIZE_BYTES) {
        return errorResponse(`Each file must be ${MAX_FILE_SIZE_MB} MB or smaller.`, 413, origin)
      }

      // Read file buffer for magic-byte detection
      const buffer = new Uint8Array(await file.arrayBuffer())
      const detected = detectFileType(buffer)
      if (!detected) {
        return errorResponse(
          'Unsupported file type. Upload JPG, PNG or WebP images, or PDF drawings.',
          400,
          origin
        )
      }

      const originalName = sanitiseOriginalName(file.name)
      const id = crypto.randomUUID()
      const tokenBytes = new Uint8Array(24)
      crypto.getRandomValues(tokenBytes)
      const token = base64urlEncode(tokenBytes)
      const tokenHash = await hashSHA256(new TextEncoder().encode(token))
      const checksum = await hashSHA256(buffer)
      const storagePath = `uploads/${crypto.randomUUID()}${detected.ext}`
      const createdAt = new Date().toISOString()
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()

      // Upload to Supabase Storage (private bucket)
      const { error: uploadError } = await supabase.storage
        .from('quotation-attachments')
        .upload(storagePath, buffer, {
          contentType: detected.mime,
          cacheControl: '3600',
          upsert: false,
        })

      if (uploadError) {
        console.error('[uploads] Storage upload failed:', uploadError.message)
        return errorResponse('The upload could not be processed.', 500, origin)
      }

      // Insert attachment record
      const { error: dbError } = await supabase
        .from('quotation_attachments')
        .insert({
          id,
          request_id: null,
          original_name: originalName,
          stored_name: originalName,
          storage_path: storagePath,
          mime_type: detected.mime,
          kind: detected.kind,
          size_bytes: file.size,
          checksum,
          upload_token_hash: tokenHash,
          status: 'pending',
          created_at: createdAt,
          expires_at: expiresAt,
        })

      if (dbError) {
        // Compensation: delete the just-uploaded Storage object.
        // Inspect the returned error — Supabase may return { error } without throwing.
        const { error: removeError } = await supabase.storage
          .from('quotation-attachments')
          .remove([storagePath])

        if (removeError) {
          console.error(
            '[uploads] Compensation Storage deletion failed:',
            sanitizeError(removeError),
          )
          // Orphan cleanup will handle the leftover object
        }
        console.error('[uploads] Database insert failed:', dbError.message)
        return errorResponse('The upload could not be processed.', 500, origin)
      }

      return jsonBody(
        {
          file: {
            id,
            token,
            name: originalName,
            size: file.size,
            type: detected.mime,
            kind: detected.kind,
            expiresAt,
          },
        },
        201,
        origin,
      )

    } catch (err) {
      console.error('[uploads] Unexpected upload error:', String(err))
      return errorResponse('The upload could not be processed.', 500, origin)
    }
  }

  // ---- DELETE: Removal ----
  if (req.method === 'DELETE') {
    try {
      const url = new URL(req.url)
      const pathParts = url.pathname.split('/').filter(Boolean)
      // Expected path: /functions/v1/uploads/{id}
      const uploadsIndex = pathParts.indexOf('uploads')
      if (uploadsIndex === -1 || uploadsIndex + 1 >= pathParts.length) {
        return errorResponse('Invalid attachment identifier.', 400, origin)
      }
      const attachmentId = pathParts[uploadsIndex + 1]

      // Strict UUID validation before any database access
      if (!isValidUuid(attachmentId)) {
        return errorResponse('Invalid attachment identifier.', 400, origin)
      }

      const token = req.headers.get('x-upload-token') || ''
      if (!token) {
        return errorResponse('Upload token is required.', 400, origin)
      }

      // Retrieve attachment record first to verify state before claiming
      const { data: existing, error: fetchError } = await supabase
        .from('quotation_attachments')
        .select('id, storage_path, upload_token_hash, status, request_id, expires_at, deletion_started_at')
        .eq('id', attachmentId)
        .single()

      if (fetchError || !existing) {
        return errorResponse('Upload not found.', 404, origin)
      }

      if (existing.status !== 'pending' || existing.request_id !== null) {
        return errorResponse('This upload has already been attached to a request.', 409, origin)
      }

      const tokenHash = await hashSHA256(new TextEncoder().encode(token))
      if (!existing.upload_token_hash || existing.upload_token_hash !== tokenHash) {
        return errorResponse('Upload token is invalid.', 403, origin)
      }

      const expiresAt = new Date(existing.expires_at).getTime()
      if (expiresAt < Date.now()) {
        return errorResponse('This upload has expired. Please re-upload it.', 400, origin)
      }

      // Atomically claim the attachment for deletion.
      // We update status from 'pending' to 'deleting' only if the attachment
      // is still pending and not yet attached. This row-level lock prevents
      // a concurrent quotation submission from attaching the same file while
      // we are deleting it, and vice versa: a quotation submission that sees
      // status='deleting' must not attach the file.
      const { data: claimed, error: claimError } = await supabase
        .from('quotation_attachments')
        .update({
          status: 'deleting',
          deletion_started_at: new Date().toISOString(),
        })
        .eq('id', attachmentId)
        .eq('status', 'pending')
        .eq('request_id', null)
        .eq('upload_token_hash', tokenHash)
        .select('id, storage_path')
        .single()

      if (claimError || !claimed) {
        // Distinguish between not-found and already-attached/deleting
        const { data: existing } = await supabase
          .from('quotation_attachments')
          .select('id, status, request_id')
          .eq('id', attachmentId)
          .single()

        if (!existing) {
          return errorResponse('Upload not found.', 404, origin)
        }
        if (existing.status !== 'pending' || existing.request_id !== null) {
          return errorResponse('This upload has already been attached to a request.', 409, origin)
        }
        return errorResponse('Upload not found.', 404, origin)
      }

      // Delete Storage object. Inspect returned error — Supabase may return
      // { error } without throwing. Treat already-missing object as
      // successfully absent only when the error is reliably a not-found response.
      const { error: removeError } = await supabase.storage
        .from('quotation-attachments')
        .remove([claimed.storage_path])

      if (removeError) {
        const msg = sanitizeError(removeError)
        console.error('[uploads] Storage deletion failed:', msg)

        if (isNotFoundError(removeError)) {
          // Object already absent — proceed with DB deletion
        } else {
          // Arbitrary Storage error: revert to 'pending' and report failure
          try {
            await supabase
              .from('quotation_attachments')
              .update({ status: 'pending', deletion_started_at: null })
              .eq('id', attachmentId)
              .eq('status', 'deleting')
          } catch {
            // Best-effort revert
          }
          return errorResponse('The upload could not be removed. Please retry.', 500, origin)
        }
      }

      // Delete database record only after confirmed Storage deletion.
      // Use { count: 'exact' } with .select('id') so deletedCount is reliable.
      const { error: dbError, count: deletedCount } = await supabase
        .from('quotation_attachments')
        .delete({ count: 'exact' })
        .select('id')
        .eq('id', attachmentId)
        .eq('status', 'deleting')
        .eq('request_id', null)

      if (dbError) {
        // DB deletion failed after Storage deletion succeeded. This is an
        // orphaned Storage object scenario. Report failure but the attachment
        // remains in 'deleting' state; cleanup-uploads can resolve it.
        console.error('[uploads] Database deletion failed after Storage removal:', dbError.message)
        return errorResponse('The upload could not be fully removed. Please retry.', 500, origin)
      }

      if ((deletedCount || 0) === 0) {
        // The record was not in 'deleting' state when we tried to delete it.
        // Verify the row doesn't exist at all (in any state) before reporting
        // success — never return success when the DB row still exists unexpectedly.
        const { data: stillExists } = await supabase
          .from('quotation_attachments')
          .select('id')
          .eq('id', attachmentId)
          .single()

        if (stillExists) {
          console.error(
            '[uploads] DB row still exists but not deletable:',
            attachmentId,
          )
          return errorResponse('The upload could not be fully removed. Please retry.', 500, origin)
        }
        // Row does not exist — end state (attachment gone) is what the client wanted.
        return jsonBody({ ok: true }, 200, origin)
      }

      return jsonBody({ ok: true }, 200, origin)

    } catch (err) {
      console.error('[uploads] Unexpected removal error:', String(err))
      return errorResponse('The upload could not be removed.', 500, origin)
    }
  }

  return errorResponse('Method not allowed.', 405, origin)
})
