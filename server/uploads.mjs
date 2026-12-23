// Secure upload handling: server-side type/size validation, random private
// filenames and short-lived pending records. Files are never written under
// public/ and are only readable through the authenticated admin endpoint.

import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { unlinkSync, writeFileSync } from 'node:fs'
import { basename, resolve } from 'node:path'
import multer from 'multer'
import { LIMITS } from '../shared/builder-schema.js'
import { nowIso } from './db.mjs'
import { hashToken } from './auth.mjs'

export class UploadValidationError extends Error {
  constructor(message, status = 400) {
    super(message)
    this.status = status
    this.name = 'UploadValidationError'
  }
}

export function resolveUploadLimits(env = process.env) {
  const maxFiles = Number.parseInt(env.MAX_FILES || '', 10)
  const maxFileSizeMb = Number.parseFloat(env.MAX_FILE_SIZE_MB || '')
  return {
    maxFiles:
      Number.isInteger(maxFiles) && maxFiles > 0 && maxFiles <= 30 ? maxFiles : LIMITS.maxFiles,
    maxFileSizeMb:
      Number.isFinite(maxFileSizeMb) && maxFileSizeMb > 0 && maxFileSizeMb <= 50
        ? maxFileSizeMb
        : LIMITS.maxFileSizeMb,
  }
}

export function createUploadMiddleware(env = process.env) {
  const { maxFileSizeMb } = resolveUploadLimits(env)
  const maxBytes = Math.round(maxFileSizeMb * 1024 * 1024)
  return multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: maxBytes,
      files: 1,
      fields: 4,
    },
  })
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

export function detectFileType(buffer) {
  if (!buffer || buffer.length < 5) return null

  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { kind: 'image', mime: 'image/jpeg', ext: '.jpg' }
  }
  if (buffer.length >= 8 && PNG_SIGNATURE.every((byte, index) => buffer[index] === byte)) {
    return { kind: 'image', mime: 'image/png', ext: '.png' }
  }
  if (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return { kind: 'image', mime: 'image/webp', ext: '.webp' }
  }
  if (buffer.toString('ascii', 0, 5) === '%PDF-') {
    return { kind: 'pdf', mime: 'application/pdf', ext: '.pdf' }
  }
  return null
}

export function sanitiseOriginalName(name) {
  const base = basename(String(name ?? 'upload'))
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[\\/]/g, '-')
    .trim()
  return (base || 'upload').slice(0, 180)
}

export function validateUploadedFile(file, env = process.env) {
  const { maxFileSizeMb } = resolveUploadLimits(env)
  const maxBytes = Math.round(maxFileSizeMb * 1024 * 1024)
  if (!file || !file.buffer) throw new UploadValidationError('No file was provided.')
  if (file.size <= 0) throw new UploadValidationError('The uploaded file is empty.')
  if (file.size > maxBytes) {
    throw new UploadValidationError(`Each file must be ${maxFileSizeMb} MB or smaller.`, 413)
  }
  const detected = detectFileType(file.buffer)
  if (!detected) {
    throw new UploadValidationError(
      'Unsupported file type. Upload JPG, PNG or WebP images, or PDF drawings.',
    )
  }
  return {
    ...detected,
    originalName: sanitiseOriginalName(file.originalname),
    size: file.size,
  }
}

export function savePendingUpload(context, file, env = process.env) {
  const { db, uploadsDir } = context
  const validated = validateUploadedFile(file, env)
  const id = randomUUID()
  const storedName = `${randomUUID()}${validated.ext}`
  const token = randomBytes(24).toString('base64url')
  const checksum = createHash('sha256').update(file.buffer).digest('hex')
  const target = resolve(uploadsDir, storedName)
  // "wx" prevents overwriting an existing path; mode 0600 keeps files private.
  writeFileSync(target, file.buffer, { mode: 0o600, flag: 'wx' })

  const createdAt = nowIso()
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
  db.prepare(
    `INSERT INTO quotation_attachments
      (id, request_id, original_name, stored_name, mime_type, kind, size_bytes, checksum, upload_token_hash, status, created_at, expires_at)
     VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
  ).run(
    id,
    validated.originalName,
    storedName,
    validated.mime,
    validated.kind,
    validated.size,
    checksum,
    hashToken(token),
    createdAt,
    expiresAt,
  )

  return {
    id,
    token,
    name: validated.originalName,
    size: validated.size,
    type: validated.mime,
    kind: validated.kind,
    expiresAt,
  }
}

export function removePendingUpload(context, id, token) {
  const { db, uploadsDir } = context
  if (!id || !token) return { ok: false, status: 400 }
  const row = db
    .prepare('SELECT id, stored_name, upload_token_hash, status FROM quotation_attachments WHERE id = ?')
    .get(id)
  if (!row) return { ok: false, status: 404 }
  if (row.status !== 'pending') return { ok: false, status: 409 }
  if (!row.upload_token_hash || row.upload_token_hash !== hashToken(token)) {
    return { ok: false, status: 403 }
  }
  try {
    unlinkSync(resolve(uploadsDir, row.stored_name))
  } catch {
    // Missing file is fine.
  }
  db.prepare("DELETE FROM quotation_attachments WHERE id = ? AND status = 'pending'").run(id)
  return { ok: true, status: 200 }
}
