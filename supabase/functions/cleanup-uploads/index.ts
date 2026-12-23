// Renocon Project Builder — Attachment Upload Cleanup Edge Function
//
// Removes expired pending uploads, recovers interrupted deletions, and removes
// orphaned Storage objects.
//
// Runs periodically (via Supabase Cron or external scheduler) to clean up:
// 1. Expired pending attachment records and their Storage objects
// 2. Stuck 'deleting' attachment records and their Storage objects
// 3. Orphaned Storage objects without matching DB records
//
// Safety rules:
// - Never deletes attached records (status != 'pending' && status != 'deleting')
// - Deletes Storage objects before DB records
// - Preserves DB records when Storage deletion fails
// - Processes in bounded batches
// - Logs sanitized errors only (no tokens or secrets)

import { serve } from 'https://deno.land/std@0.177.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import {
  isNotFoundError,
  isOlderThanThreshold,
  isWithinUploadsFolder,
  reconstructFullPath,
  sanitizeError,
  computeNextOffset,
} from '../_shared/storage-helpers.js'

const ALLOWED_ORIGINS = []

const BATCH_SIZE = 50
const ORPHAN_AGE_THRESHOLD_HOURS = 2
const DELETING_RECOVERY_THRESHOLD_MINUTES = 30

function corsHeaders(origin: string | null): Record<string, string> {
  const allowOrigin = origin && ALLOWED_ORIGINS.includes(origin) ? origin : ''
  return {
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cleanup-secret',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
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

// Constant-time comparison to avoid timing attacks on the cleanup secret.
// Hashes both values with SHA-256 then compares fixed-length digests without
// early exit based on length. Returns true only if both inputs match exactly.
async function constantTimeEq(a: string, b: string): Promise<boolean> {
  const hashA = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(a))
  const hashB = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(b))
  const arrA = new Uint8Array(hashA)
  const arrB = new Uint8Array(hashB)
  let diff = 0
  for (let i = 0; i < arrA.length; i++) {
    diff |= arrA[i] ^ arrB[i]
  }
  return diff === 0
}

serve(async (req) => {
  const origin = req.headers.get('origin')

  // CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders(origin) })
  }

  if (req.method !== 'POST') {
    return errorResponse('Method not allowed.', 405, origin)
  }

  // Cleanup secret is REQUIRED — prevents unauthorized triggering
  const cleanupSecret = Deno.env.get('CLEANUP_SECRET')
  if (!cleanupSecret) {
    return errorResponse('Cleanup service is not configured on the server.', 500, origin)
  }
  const providedSecret = req.headers.get('x-cleanup-secret') || ''
  if (!constantTimeEq(providedSecret, cleanupSecret)) {
    return errorResponse('Unauthorized cleanup request.', 401, origin)
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const supabaseServiceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')

  if (!supabaseUrl || !supabaseServiceRoleKey) {
    return errorResponse('Cleanup service is not configured on the server.', 500, origin)
  }

  const supabase = createClient(supabaseUrl, supabaseServiceRoleKey, {
    auth: { persistSession: false },
  })

  const now = new Date()
  const cutoffTime = new Date(now.getTime() - ORPHAN_AGE_THRESHOLD_HOURS * 60 * 60 * 1000).toISOString()
  const deletingCutoffTime = new Date(
    now.getTime() - DELETING_RECOVERY_THRESHOLD_MINUTES * 60 * 1000
  ).toISOString()

  let cleanedUploads = 0
  let cleanedDeleting = 0
  let cleanedOrphans = 0
  let cleanedRateLimits = 0
  let errors: string[] = []

  // ---- Step 1: Clean up expired pending uploads ----
  try {
    const { data: expiredAttachments, error: listError } = await supabase
      .from('quotation_attachments')
      .select('id, storage_path')
      .eq('status', 'pending')
      .lt('expires_at', now.toISOString())
      .limit(BATCH_SIZE)

    if (listError) {
      console.error('[cleanup-uploads] Failed to list expired attachments:', listError.message)
      return errorResponse('Cleanup failed.', 500, origin)
    }

    for (const attachment of expiredAttachments || []) {
      // Atomically claim the pending row before touching Storage.
      // Conditional on matching ID, pending status, unattached (request_id IS NULL),
      // and still expired. This prevents deleting a Storage object belonging to
      // an attachment that a quotation submission has concurrently attached.
      const { data: claimed, error: claimError } = await supabase
        .from('quotation_attachments')
        .update({
          status: 'deleting',
          deletion_started_at: now.toISOString(),
        })
        .eq('id', attachment.id)
        .eq('status', 'pending')
        .eq('request_id', null)
        .lt('expires_at', now.toISOString())
        .select('id, storage_path')
        .single()

      if (claimError || !claimed) {
        // Row no longer pending/expired/unattached — may have been concurrently
        // attached to a quotation. Skip without touching Storage.
        console.error(
          '[cleanup-uploads] Expired attachment could not be claimed:',
          attachment.id,
        )
        continue
      }

      // Delete Storage object only after a successful claim. Inspect returned
      // error — Supabase may return { error } without throwing.
      let storageDeleted = false
      const { error: removeError } = await supabase.storage
        .from('quotation-attachments')
        .remove([claimed.storage_path])

      if (removeError) {
        const msg = sanitizeError(removeError)
        // Confirmed not-found: object already absent — proceed with DB cleanup.
        if (isNotFoundError(removeError)) {
          storageDeleted = true
        } else {
          // Arbitrary Storage error: retain the row in 'deleting' state so
          // Step 2 stale-deletion recovery can retry later. Report and continue.
          console.error(
            '[cleanup-uploads] Storage deletion failed for claimed attachment',
            claimed.id,
            ':',
            msg,
          )
          errors.push(`Storage deletion failed for ${claimed.id}: ${msg}`)
          continue
        }
      } else {
        storageDeleted = true
      }

      if (storageDeleted) {
        // Delete DB record only after Storage deletion or confirmed absence.
        // Conditional on matching ID, deleting status, and unattached.
        const { error: dbError, count: deletedCount } = await supabase
          .from('quotation_attachments')
          .delete({ count: 'exact' })
          .select('id')
          .eq('id', claimed.id)
          .eq('status', 'deleting')
          .eq('request_id', null)

        if (dbError) {
          console.error(
            '[cleanup-uploads] DB deletion failed for claimed attachment',
            claimed.id,
            ':',
            dbError.message,
          )
          errors.push(`DB deletion failed for ${claimed.id}: ${dbError.message}`)
          continue
        }

        if ((deletedCount || 0) === 0) {
          // Row no longer in 'deleting' state — may have been concurrently
          // attached to a quotation. Preserve it.
          console.error(
            '[cleanup-uploads] Claimed attachment no longer deletable:',
            claimed.id,
          )
          continue
        }
        cleanedUploads++
      }
    }
  } catch (err) {
    console.error('[cleanup-uploads] Unexpected error during expired cleanup:', String(err))
    errors.push(`Unexpected error: ${String(err)}`)
  }

  // ---- Step 2: Recover stuck 'deleting' uploads ----
  try {
    const { data: deletingAttachments, error: deletingListError } = await supabase
      .from('quotation_attachments')
      .select('id, storage_path')
      .eq('status', 'deleting')
      .eq('request_id', null)
      .lt('deletion_started_at', deletingCutoffTime)
      .limit(BATCH_SIZE)

    if (deletingListError) {
      console.error('[cleanup-uploads] Failed to list deleting attachments:', deletingListError.message)
      errors.push(`Deleting listing failed: ${String(deletingListError)}`)
    } else {
      for (const attachment of deletingAttachments || []) {
        // Delete Storage object first. Inspect returned error — Supabase may
        // return { error } without throwing.
        let storageDeleted = false
        const { error: removeError } = await supabase.storage
          .from('quotation-attachments')
          .remove([attachment.storage_path])

        if (removeError) {
          const msg = sanitizeError(removeError)
          // If object already absent, treat as deleted and proceed with DB cleanup
          if (isNotFoundError(removeError)) {
            storageDeleted = true
          } else {
            console.error(
              '[cleanup-uploads] Storage deletion failed for deleting attachment',
              attachment.id,
              ':',
              msg,
            )
            errors.push(`Storage deletion failed for ${attachment.id}: ${msg}`)
            continue
          }
        } else {
          storageDeleted = true
        }

        if (storageDeleted) {
          // Delete DB record only after Storage deletion succeeded
          const { error: dbError, count: deletedCount } = await supabase
            .from('quotation_attachments')
            .delete({ count: 'exact' })
            .select('id')
            .eq('id', attachment.id)
            .eq('status', 'deleting')
            .eq('request_id', null)

          if (dbError) {
            console.error(
              '[cleanup-uploads] DB deletion failed for deleting',
              attachment.id,
              ':',
              dbError.message,
            )
            errors.push(`DB deletion failed for deleting ${attachment.id}: ${dbError.message}`)
            continue
          }

          if ((deletedCount || 0) === 0) {
            // Row no longer in 'deleting' state — may have been concurrently
            // attached to a quotation. Preserve it.
            console.error(
              '[cleanup-uploads] Deleting attachment no longer deletable:',
              attachment.id,
            )
            continue
          }
          cleanedDeleting++
        }
      }
    }
  } catch (err) {
    console.error('[cleanup-uploads] Unexpected error during deleting cleanup:', String(err))
    errors.push(`Unexpected error: ${String(err)}`)
  }

  // ---- Step 3: Orphan recovery ----
  try {
    // List objects in the 'uploads' folder (not bucket root) with real pagination.
    let offset = 0 | 0
    const pageSize = 1000
    let hasMore = true

    while (hasMore) {
      const { data: storageObjects, error: listError } = await supabase.storage
        .from('quotation-attachments')
        .list('uploads', {
          limit: pageSize,
          offset,
          sortBy: { column: 'name', order: 'asc' },
        })

      if (listError) {
        console.error('[cleanup-uploads] Failed to list Storage objects:', sanitizeError(listError))
        errors.push(`Storage listing failed: ${sanitizeError(listError)}`)
        break
      }

      const objects = storageObjects || []

      // Paginate the DB attachment-path query so records beyond the API row
      // limit cannot be silently omitted (which would cause false orphans).
      const dbPaths = new Set<string>()
      let dbFrom = 0 | 0
      const dbPageSize = 1000
      let hasMoreDb = true

      while (hasMoreDb) {
        const { data: dbPage, error: dbError } = await supabase
          .from('quotation_attachments')
          .select('storage_path')
          .range(dbFrom, dbFrom + dbPageSize - 1)

        if (dbError) {
          console.error('[cleanup-uploads] Failed to list DB attachments:', dbError.message)
          errors.push(`DB listing failed: ${sanitizeError(dbError)}`)
          break
        }

        const page = dbPage || []
        for (const a of page) {
          if (a.storage_path) dbPaths.add(a.storage_path)
        }

        hasMoreDb = page.length === dbPageSize
        dbFrom += dbPageSize
      }

      // Delete orphans older than the threshold
      for (const obj of objects) {
        if (!obj.name) continue

        // Reconstruct full path: names returned from listing 'uploads' are
        // relative to that folder, so prepend 'uploads/'.
        const fullPath = reconstructFullPath('uploads', obj.name)

        // Never delete objects outside the uploads folder.
        if (!fullPath || !isWithinUploadsFolder(fullPath)) continue

        if (dbPaths.has(fullPath)) continue // Still referenced by DB

        // Check age: only delete objects older than the threshold.
        if (!isOlderThanThreshold(obj, new Date(cutoffTime).getTime())) {
          continue // Too young, might be an in-progress upload
        }

        // Delete orphaned Storage object, inspecting the returned error.
        const { error: removeError } = await supabase.storage
          .from('quotation-attachments')
          .remove([fullPath])

        if (removeError) {
          const msg = sanitizeError(removeError)
          console.error('[cleanup-uploads] Orphan deletion failed for', fullPath, ':', msg)
          errors.push(`Orphan deletion failed for ${fullPath}: ${msg}`)
          continue
        }

        cleanedOrphans++
      }

      // Advance offset by the number of returned objects. Stop when the page
      // is shorter than the page size — never re-process the first page.
      hasMore = objects.length === pageSize
      if (hasMore) {
        offset = computeNextOffset(offset, pageSize, objects.length) || offset + objects.length
      }
    }
  } catch (err) {
    console.error('[cleanup-uploads] Unexpected error during orphan cleanup:', String(err))
    errors.push(`Orphan cleanup error: ${String(err)}`)
  }

  // ---- Step 4: Clean up expired rate-limit records ----
  try {
    const { error: rateCleanupError } = await supabase.rpc('cleanup_upload_rate_limits')

    if (rateCleanupError) {
      console.error('[cleanup-uploads] Rate-limit cleanup failed:', rateCleanupError.message)
      errors.push(`Rate-limit cleanup failed: ${rateCleanupError.message}`)
    } else {
      cleanedRateLimits = 1
    }
  } catch (err) {
    console.error('[cleanup-uploads] Rate-limit cleanup error:', String(err))
    errors.push(`Rate-limit cleanup error: ${String(err)}`)
  }

  return jsonBody(
    {
      cleanedUploads,
      cleanedDeleting,
      cleanedOrphans,
      cleanedRateLimits,
      errors: errors.length > 0 ? errors : undefined,
    },
    200,
    origin,
  )
})
