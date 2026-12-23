// Small server-side security and utility helpers.

import { getAdminFromRequest } from './auth.mjs'

export function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next)
  }
}

export function securityHeaders() {
  return (req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('X-Frame-Options', 'DENY')
    res.setHeader('Referrer-Policy', 'same-origin')
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    if (req.path.startsWith('/api')) {
      res.setHeader('Cache-Control', 'no-store')
    }
    next()
  }
}

export function createRateLimiter({ windowMs, max, message = 'Too many requests. Please try again shortly.', keyFn }) {
  const buckets = new Map()
  let lastSweep = Date.now()

  return (req, res, next) => {
    const now = Date.now()
    if (now - lastSweep > windowMs) {
      lastSweep = now
      for (const [key, bucket] of buckets) {
        if (bucket.resetAt <= now) buckets.delete(key)
      }
    }
    const key = keyFn ? keyFn(req) : req.ip || 'unknown'
    let bucket = buckets.get(key)
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + windowMs }
      buckets.set(key, bucket)
    }
    bucket.count += 1
    const remaining = Math.max(0, max - bucket.count)
    res.setHeader('RateLimit-Limit', String(max))
    res.setHeader('RateLimit-Remaining', String(remaining))
    if (bucket.count > max) {
      res.setHeader('Retry-After', String(Math.ceil((bucket.resetAt - now) / 1000)))
      res.status(429).json({ error: message })
      return
    }
    next()
  }
}

export function createOriginGuard(allowedOrigins = []) {
  const allowed = new Set(allowedOrigins.filter(Boolean))
  return (req, res, next) => {
    const origin = req.headers.origin
    if (!origin) return next()
    const host = req.headers.host || ''
    const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim()
    const candidates = [`http://${host}`, `https://${host}`]
    if (forwardedProto) candidates.push(`${forwardedProto}://${host}`)
    if (allowed.has(origin) || candidates.includes(origin)) return next()
    res.status(403).json({ error: 'Request origin is not allowed.' })
  }
}

export function requireAdmin(db, { role = null } = {}) {
  return (req, res, next) => {
    const admin = getAdminFromRequest(db, req)
    if (!admin) {
      res.status(401).json({ error: 'Authentication required.' })
      return
    }
    if (role && admin.role !== role && admin.role !== 'admin') {
      res.status(403).json({ error: 'You do not have permission to perform this action.' })
      return
    }
    req.admin = admin
    next()
  }
}

export function getRequestIp(req) {
  return req.ip || req.socket?.remoteAddress || 'unknown'
}

export function sendError(res, status, message, details) {
  const payload = { error: message }
  if (details !== undefined) payload.details = details
  res.status(status).json(payload)
}
