// Admin authentication helpers: scrypt password hashing and DB-backed
// HttpOnly session cookies. No hardcoded credentials exist anywhere.

import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { nowIso } from './db.mjs'

export const SESSION_COOKIE = 'renocon_admin_session'
const SESSION_TTL_MS = 12 * 60 * 60 * 1000
const MIN_PASSWORD_LENGTH = 12

export function hashPassword(password) {
  const salt = randomBytes(16)
  const derived = scryptSync(String(password), salt, 64)
  return `scrypt$${salt.toString('hex')}$${derived.toString('hex')}`
}

export function verifyPassword(password, stored) {
  if (typeof stored !== 'string') return false
  const parts = stored.split('$')
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false
  try {
    const salt = Buffer.from(parts[1], 'hex')
    const expected = Buffer.from(parts[2], 'hex')
    const derived = scryptSync(String(password), salt, 64)
    return expected.length === derived.length && timingSafeEqual(expected, derived)
  } catch {
    return false
  }
}

export function validateAdminCredentials({ email, password }) {
  const cleanEmail = String(email ?? '').trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
    return { error: 'Please enter a valid admin email address.' }
  }
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    return { error: `Admin passwords must be at least ${MIN_PASSWORD_LENGTH} characters.` }
  }
  return { email: cleanEmail, password }
}

export function createAdminUser(db, { email, password, name = '', role = 'admin' }) {
  const validated = validateAdminCredentials({ email, password })
  if (validated.error) throw new Error(validated.error)
  const existing = db.prepare('SELECT id FROM admin_users WHERE email = ? COLLATE NOCASE').get(validated.email)
  if (existing) throw new Error('An admin user with that email already exists.')
  const passwordHash = hashPassword(password)
  const result = db
    .prepare(
      `INSERT INTO admin_users (email, name, password_hash, role, is_active, created_at)
       VALUES (?, ?, ?, ?, 1, ?)`,
    )
    .run(validated.email, String(name || '').trim().slice(0, 120), passwordHash, role === 'viewer' ? 'viewer' : 'admin', nowIso())
  return { id: Number(result.lastInsertRowid), email: validated.email, name: String(name || '').trim(), role }
}

export function bootstrapAdminFromEnv(db) {
  const existing = db.prepare('SELECT COUNT(*) AS count FROM admin_users').get()
  if (Number(existing.count) > 0) return null
  const email = process.env.ADMIN_BOOTSTRAP_EMAIL
  const password = process.env.ADMIN_BOOTSTRAP_PASSWORD
  if (!email || !password) return null
  try {
    const admin = createAdminUser(db, {
      email,
      password,
      name: process.env.ADMIN_BOOTSTRAP_NAME || 'Administrator',
    })
    return admin
  } catch (error) {
    console.warn(`[auth] Could not create bootstrap admin: ${error.message}`)
    return null
  }
}

export function hashToken(token) {
  return createHash('sha256').update(String(token)).digest('hex')
}

export function createAdminSession(db, adminUserId, ttlMs = SESSION_TTL_MS) {
  const token = randomBytes(32).toString('base64url')
  const now = new Date()
  const expires = new Date(now.getTime() + ttlMs)
  db.prepare(
    `INSERT INTO admin_sessions (token_hash, admin_user_id, created_at, expires_at, last_seen_at)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(hashToken(token), adminUserId, now.toISOString(), expires.toISOString(), now.toISOString())
  return { token, expiresAt: expires, maxAgeSeconds: Math.floor(ttlMs / 1000) }
}

export function parseCookies(header) {
  const cookies = {}
  if (!header) return cookies
  for (const part of String(header).split(';')) {
    const index = part.indexOf('=')
    if (index === -1) continue
    const key = part.slice(0, index).trim()
    const value = part.slice(index + 1).trim()
    if (!key) continue
    try {
      cookies[key] = decodeURIComponent(value)
    } catch {
      cookies[key] = value
    }
  }
  return cookies
}

export function getSessionToken(req) {
  const cookies = parseCookies(req.headers.cookie)
  return cookies[SESSION_COOKIE] || ''
}

export function getAdminFromRequest(db, req) {
  const token = getSessionToken(req)
  if (!token) return null
  const tokenHash = hashToken(token)
  const row = db
    .prepare(
      `SELECT s.id AS session_id, s.expires_at, a.id, a.email, a.name, a.role, a.is_active
       FROM admin_sessions s
       JOIN admin_users a ON a.id = s.admin_user_id
       WHERE s.token_hash = ?`,
    )
    .get(tokenHash)
  if (!row) return null
  if (new Date(row.expires_at).getTime() <= Date.now() || Number(row.is_active) !== 1) {
    db.prepare('DELETE FROM admin_sessions WHERE id = ?').run(row.session_id)
    return null
  }
  db.prepare('UPDATE admin_sessions SET last_seen_at = ? WHERE id = ?').run(nowIso(), row.session_id)
  return {
    id: Number(row.id),
    email: row.email,
    name: row.name || '',
    role: row.role,
    sessionId: Number(row.session_id),
  }
}

export function deleteSessionByToken(db, token) {
  if (!token) return
  db.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').run(hashToken(token))
}

export function buildSessionCookie(token, maxAgeSeconds, { secure = false } = {}) {
  const parts = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'SameSite=Strict',
    'Path=/api/admin',
    `Max-Age=${maxAgeSeconds}`,
  ]
  if (secure) parts.push('Secure')
  return parts.join('; ')
}

export function buildClearedSessionCookie({ secure = false } = {}) {
  const parts = [
    `${SESSION_COOKIE}=`,
    'HttpOnly',
    'SameSite=Strict',
    'Path=/api/admin',
    'Max-Age=0',
  ]
  if (secure) parts.push('Secure')
  return parts.join('; ')
}
