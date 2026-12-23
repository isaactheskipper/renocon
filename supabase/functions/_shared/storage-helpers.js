// Renocon Project Builder — Shared Storage/helpers for Edge Functions.
//
// Pure functions with no Supabase or Deno dependencies, safe to unit-test
// in Node.js without a live Supabase project.
//
// Used by:
//   supabase/functions/uploads/index.ts
//   supabase/functions/cleanup-uploads/index.ts

// Reconstruct full storage path from folder and object name.
// When listing a subfolder, Supabase returns names relative to that folder.
export function reconstructFullPath(folder, name) {
  if (!name) return null
  return folder === '' ? name : `${folder}/${name}`
}

// Check if a path is within the uploads folder.
export function isWithinUploadsFolder(path) {
  return typeof path === 'string' && path.startsWith('uploads/')
}

// Check if a Storage object is older than the given cutoff time (ms).
// Returns false when the object has no usable timestamp.
export function isOlderThanThreshold(obj, cutoffTimeMs) {
  if (!obj || typeof obj !== 'object') return false
  const lastModified = obj.updated_at || obj.created_at || null
  if (lastModified === null) return false
  const objTime = new Date(lastModified).getTime()
  return !isNaN(objTime) && objTime <= cutoffTimeMs
}

// Check if a Storage error indicates the object was already absent (not found).
export function isNotFoundError(error) {
  if (!error) return false
  const msg = error && error.message ? String(error.message) : String(error)
  return /not found|404/i.test(msg)
}

// Sanitize error messages before logging — redact potential tokens/secrets.
// Strips the "Error: " prefix that String() adds to Error objects.
export function sanitizeError(err) {
  const msg = err && err.message ? String(err.message) : String(err)
  return msg.replace(/eyJ[A-Za-z0-9-_]+\.[A-Za-z0-9-_]+\.[A-Za-z0-9-_]+/g, '[REDACTED_TOKEN]')
}

// Compute the next pagination offset for Supabase Storage .list().
// Returns null when there are no more pages (page shorter than pageSize).
export function computeNextOffset(currentOffset, pageSize, itemsReturned) {
  if (itemsReturned < pageSize) return null
  return currentOffset + itemsReturned
}
