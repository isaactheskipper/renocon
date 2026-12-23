// Renocon Project Builder backend: API, secure uploads, quotation requests,
// admin dashboard and static hosting for the built site.
//
// Run: `node server/index.mjs` (or `npm run server`). In development the Vite
// dev server proxies /api to this process (default http://localhost:8787).

import express from 'express'
import { existsSync } from 'node:fs'
import { resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import multer from 'multer'

import {
  cleanExpiredPendingUploads,
  createDatabase,
  getActivePricingConfig,
  getActivePricingRow,
  nowIso,
  withTransaction,
} from './db.mjs'
import {
  bootstrapAdminFromEnv,
  buildClearedSessionCookie,
  buildSessionCookie,
  createAdminSession,
  deleteSessionByToken,
  getAdminFromRequest,
  getSessionToken,
  hashToken,
  verifyPassword,
} from './auth.mjs'
import {
  createRateLimiter,
  createOriginGuard,
  getRequestIp,
  requireAdmin,
  securityHeaders,
  asyncHandler,
} from './helpers.mjs'
import {
  createUploadMiddleware,
  removePendingUpload,
  resolveUploadLimits,
  savePendingUpload,
  UploadValidationError,
} from './uploads.mjs'
import { resolveMailConfig, sendQuotationNotifications } from './email.mjs'

import {
  QUOTATION_STATUSES,
  SERVICE_KEYS,
  SERVICE_LABELS,
  getServiceDefinition,
} from '../shared/builder-schema.js'
import { sanitiseServiceConfig } from '../shared/builder-sanitize.js'
import {
  validateCustomer,
  validateProjectDetails,
  validateProjectType,
  validateServiceConfig,
  validateServices,
} from '../shared/builder-validation.js'
import { describeProjectType, describeService } from '../shared/builder-summary.js'
import {
  DEFAULT_PRICING_CONFIG,
  normalisePricingConfig,
  validatePricingConfig,
} from '../shared/pricing-config.js'
import { calculateEstimate } from '../shared/pricing-engine.js'

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)))
const REFERENCE_RE = /^REN-\d{4}-\d{5}$/

class HttpError extends Error {
  constructor(status, message, details) {
    super(message)
    this.status = status
    this.details = details
  }
}

const clean = (value) => String(value ?? '').trim()
const parseJson = (value, fallback) => {
  try {
    return JSON.parse(value)
  } catch {
    return fallback
  }
}

function publicPricing(config) {
  // The live estimator needs the rates; everything in this object is already
  // public in the browser bundle. No secrets are ever stored in pricing config.
  return normalisePricingConfig(config)
}

function generateReference(db, now = new Date()) {
  const year = now.getUTCFullYear()
  const row = db
    .prepare(
      `INSERT INTO reference_sequences (year, last_value) VALUES (?, 1)
       ON CONFLICT(year) DO UPDATE SET last_value = last_value + 1
       RETURNING last_value`,
    )
    .get(year)
  const sequence = Number(row.last_value)
  return `REN-${year}-${String(sequence).padStart(5, '0')}`
}

function isSecureRequest(req, env) {
  if (String(env.COOKIE_SECURE || '').toLowerCase() === 'true') return true
  if (req.secure) return true
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim()
  return proto === 'https'
}

function attachmentPath(uploadsDir, storedName) {
  const target = resolve(uploadsDir, storedName)
  // Defence in depth: stored names are generated UUIDs, never user input.
  if (!target.startsWith(resolve(uploadsDir) + sep)) {
    throw new HttpError(400, 'Invalid attachment path.')
  }
  return target
}

export function createApp({
  dataDir,
  dbPath,
  env = process.env,
  serveDist = true,
  logger = console,
} = {}) {
  const context = createDatabase({ dataDir, dbPath })
  const { db, uploadsDir } = context
  bootstrapAdminFromEnv(db)
  try {
    cleanExpiredPendingUploads(context)
  } catch {
    // Expired upload cleanup is best-effort.
  }

  const app = express()
  app.disable('x-powered-by')
  app.set('trust proxy', 1)

  app.use(securityHeaders())
  app.use(createOriginGuard([env.APP_PUBLIC_URL]))
  app.use(express.json({ limit: '1mb' }))

  // Periodic cleanup of expired pending uploads and sessions.
  const cleanupTimer = setInterval(() => {
    try {
      cleanExpiredPendingUploads(context)
    } catch {
      // Ignore periodic cleanup errors.
    }
  }, 30 * 60 * 1000)
  cleanupTimer.unref?.()

  const apiLimiter = createRateLimiter({
    windowMs: 5 * 60 * 1000,
    max: 600,
    message: 'Too many requests. Please try again shortly.',
  })
  const uploadLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 80,
    message: 'Too many uploads. Please wait a few minutes and try again.',
  })
  const submitLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 30,
    message: 'Too many quotation requests. Please wait a few minutes and try again.',
  })
  const loginLimiter = createRateLimiter({
    windowMs: 10 * 60 * 1000,
    max: 30,
    message: 'Too many sign-in attempts. Please wait a few minutes and try again.',
  })

  const upload = createUploadMiddleware(env)

  app.use('/api', apiLimiter)

  /* --------------------------------------------------------------------- */
  /* Public builder API                                                    */
  /* --------------------------------------------------------------------- */

  app.get('/api/health', (req, res) => {
    res.json({ ok: true, time: nowIso() })
  })

  app.get('/api/builder/config', (req, res) => {
    const pricing = publicPricing(getActivePricingConfig(db))
    res.json({
      pricing,
      limits: resolveUploadLimits(env),
      acceptedTypes: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
      emailConfigured: resolveMailConfig(env).configured,
    })
  })

  app.post(
    '/api/builder/estimate',
    asyncHandler(async (req, res) => {
      const body = req.body && typeof req.body === 'object' ? req.body : {}
      const pricing = getActivePricingConfig(db)
      const enabled = SERVICE_KEYS.filter((key) => pricing.services?.[key]?.enabled !== false)
      const servicesError = validateServices(body.services, enabled)
      if (servicesError) {
        res.status(422).json({ error: servicesError })
        return
      }
      const services = [...new Set(body.services)]
      const configs = {}
      for (const key of services) {
        configs[key] = sanitiseServiceConfig(key, body.configs?.[key])
      }
      const estimate = calculateEstimate({ services, configs }, pricing)
      res.json({ estimate, pricingVersion: pricing.version })
    }),
  )

  app.post(
    '/api/builder/uploads',
    uploadLimiter,
    (req, res, next) => {
      upload.single('file')(req, res, (error) => {
        if (!error) return next()
        next(error)
      })
    },
    asyncHandler(async (req, res) => {
      if (!req.file) throw new HttpError(400, 'No file was provided.')
      // Enforce the overall pending-upload quota per project/session by
      // relying on the file count limit at submission and expiry cleanup.
      const saved = savePendingUpload(context, req.file, env)
      res.status(201).json({ file: saved })
    }),
  )

  app.delete(
    '/api/builder/uploads/:id',
    uploadLimiter,
    asyncHandler(async (req, res) => {
      const token = clean(req.headers['x-upload-token'] || req.body?.token)
      const result = removePendingUpload(context, req.params.id, token)
      if (!result.ok) {
        const messages = {
          400: 'Upload token is required.',
          403: 'Upload token is invalid.',
          404: 'Upload not found.',
          409: 'This upload has already been attached to a request.',
        }
        throw new HttpError(result.status, messages[result.status] || 'Could not remove the upload.')
      }
      res.json({ ok: true })
    }),
  )

  app.post(
    '/api/builder/quotes',
    submitLimiter,
    asyncHandler(async (req, res) => {
      const body = req.body && typeof req.body === 'object' ? req.body : {}
      const pricing = getActivePricingConfig(db)
      const enabled = SERVICE_KEYS.filter((key) => pricing.services?.[key]?.enabled !== false)

      const fieldErrors = {}
      const projectTypeError = validateProjectType(body.projectType)
      if (projectTypeError) fieldErrors.projectType = projectTypeError

      const servicesError = validateServices(body.services, enabled)
      if (servicesError) fieldErrors.services = servicesError
      const services = Array.isArray(body.services) ? [...new Set(body.services)] : []

      const configs = {}
      for (const key of services) {
        if (!SERVICE_KEYS.includes(key) || !enabled.includes(key)) continue
        const sanitised = sanitiseServiceConfig(key, body.configs?.[key])
        configs[key] = sanitised
        const errors = validateServiceConfig(key, sanitised)
        if (Object.keys(errors).length > 0) {
          fieldErrors[`configs.${key}`] = { message: 'Please review this service configuration.', errors }
        }
      }

      const details = {
        location: clean(body.details?.location),
        address: clean(body.details?.address),
        budget: clean(body.details?.budget),
        notes: clean(body.details?.notes),
      }
      const detailErrors = validateProjectDetails(details)
      for (const [key, message] of Object.entries(detailErrors)) {
        fieldErrors[`details.${key}`] = message
      }

      const customer = {
        name: clean(body.customer?.name),
        email: clean(body.customer?.email).toLowerCase(),
        phone: clean(body.customer?.phone),
        company: clean(body.customer?.company),
      }
      const customerErrors = validateCustomer(customer)
      for (const [key, message] of Object.entries(customerErrors)) {
        fieldErrors[`customer.${key}`] = message
      }

      const attachmentsInput = Array.isArray(body.attachments) ? body.attachments : []
      const limits = resolveUploadLimits(env)
      const seenAttachmentIds = new Set()
      for (const item of attachmentsInput) {
        const id = clean(item?.id)
        const token = clean(item?.token)
        if (!id || !token || seenAttachmentIds.has(id)) {
          fieldErrors.attachments = 'One or more attachments are invalid.'
          break
        }
        seenAttachmentIds.add(id)
      }
      if (attachmentsInput.length > limits.maxFiles) {
        fieldErrors.attachments = `You can upload up to ${limits.maxFiles} files.`
      }

      if (Object.keys(fieldErrors).length > 0) {
        res.status(422).json({
          error: 'Please review the highlighted information and try again.',
          fieldErrors,
        })
        return
      }

      // Server-side authoritative estimate. Client totals are never trusted.
      const estimate = calculateEstimate(
        { services, configs },
        pricing,
      )
      const pricingRow = getActivePricingRow(db)
      const createdAt = nowIso()

      let created
      try {
        created = withTransaction(db, () => {
          // 1. Customer record (unique by email, case-insensitive).
          const existing = db
            .prepare('SELECT id FROM customers WHERE email = ? COLLATE NOCASE')
            .get(customer.email)
          let customerId
          if (existing) {
            customerId = Number(existing.id)
            db.prepare(
              `UPDATE customers SET full_name = ?, phone = ?, company = ?, updated_at = ? WHERE id = ?`,
            ).run(customer.name, customer.phone, customer.company || null, createdAt, customerId)
          } else {
            const inserted = db
              .prepare(
                `INSERT INTO customers (full_name, email, phone, company, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?)`,
              )
              .run(customer.name, customer.email, customer.phone, customer.company || null, createdAt, createdAt)
            customerId = Number(inserted.lastInsertRowid)
          }

          // 2. Reference + quotation request with full historical snapshot.
          const reference = generateReference(db, new Date(createdAt))
          const requestColumns = [
            'reference', 'customer_id', 'customer_name', 'customer_email', 'customer_phone',
            'customer_company', 'project_type', 'location', 'address', 'budget_range', 'notes', 'status',
            'pricing_version', 'pricing_snapshot_json', 'specifications_json', 'estimate_json',
            'base_cost', 'base_cost_high', 'contingency_rate', 'contingency_amount', 'contingency_amount_high',
            'subtotal', 'subtotal_high', 'vat_enabled', 'vat_rate', 'vat_amount', 'vat_amount_high',
            'total', 'total_high', 'vat_treatment', 'manual_assessment_required', 'manual_review_required',
            'manual_review_reasons_json', 'created_at', 'updated_at',
          ]
          const requestValues = [
            reference, customerId, customer.name, customer.email, customer.phone,
            customer.company || null, body.projectType, details.location, details.address,
            details.budget || null, details.notes || null, 'New',
            pricing.version, JSON.stringify(pricing),
            JSON.stringify({ projectType: body.projectType, services, configs, details }),
            JSON.stringify(estimate), estimate.baseCost, estimate.baseCostHigh,
            estimate.contingency.rate, estimate.contingency.amount, estimate.contingency.amountHigh,
            estimate.subtotal, estimate.subtotalHigh, estimate.vat.enabled ? 1 : 0,
            estimate.vat.rate, estimate.vat.amount, estimate.vat.amountHigh,
            estimate.total, estimate.totalHigh, estimate.vat.treatment,
            estimate.manualAssessmentRequired ? 1 : 0, estimate.manualReviewRequired ? 1 : 0,
            JSON.stringify(estimate.manualReviewReasons), createdAt, createdAt,
          ]
          const requestInsert = db
            .prepare(
              `INSERT INTO quotation_requests (${requestColumns.join(', ')})
               VALUES (${requestColumns.map(() => '?').join(', ')})`,
            )
            .run(...requestValues)
          const requestId = Number(requestInsert.lastInsertRowid)

          // 3. Services + line items.
          const insertService = db.prepare(
            `INSERT INTO quotation_services (
              request_id, service_key, label, specifications_json, line_items_json,
              unquoted_items_json, incomplete_reasons_json, subtotal, subtotal_high, manual_review_required
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          const insertLine = db.prepare(
            `INSERT INTO quotation_line_items (
              request_id, service_key, item_key, label, detail, quantity, unit,
              unit_rate, unit_rate_high, amount, amount_high, note
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          const serviceRecords = []
          for (const serviceResult of estimate.services) {
            const specifications = describeService(serviceResult.key, configs[serviceResult.key])
            insertService.run(
              requestId,
              serviceResult.key,
              serviceResult.label,
              JSON.stringify(specifications),
              JSON.stringify(serviceResult.lineItems),
              JSON.stringify(serviceResult.unquotedItems),
              JSON.stringify(serviceResult.incompleteReasons),
              serviceResult.subtotal,
              serviceResult.subtotalHigh,
              serviceResult.requiresReview ? 1 : 0,
            )
            for (const item of serviceResult.lineItems) {
              insertLine.run(
                requestId,
                serviceResult.key,
                item.key,
                item.label,
                item.detail || null,
                item.quantity ?? null,
                item.unit || null,
                item.unitRate ?? null,
                item.unitRateHigh ?? item.unitRate ?? null,
                item.amount,
                item.amountHigh,
                item.note || null,
              )
            }
            serviceRecords.push({
              key: serviceResult.key,
              label: serviceResult.label,
              specifications,
              lineItems: serviceResult.lineItems,
              unquotedItems: serviceResult.unquotedItems,
            })
          }

          // 4. Link validated pending uploads to this request.
          const attachments = []
          const selectAttachment = db.prepare('SELECT * FROM quotation_attachments WHERE id = ?')
          const linkAttachment = db.prepare(
            `UPDATE quotation_attachments
             SET request_id = ?, status = 'attached', linked_at = ?
             WHERE id = ? AND status = 'pending' AND request_id IS NULL`,
          )
          for (const item of attachmentsInput) {
            const row = selectAttachment.get(clean(item.id))
            if (!row || row.status !== 'pending' || row.request_id !== null) {
              throw new HttpError(400, 'One or more uploaded files are no longer available. Please re-upload them.')
            }
            if (!row.upload_token_hash || row.upload_token_hash !== hashToken(clean(item.token))) {
              throw new HttpError(403, 'One or more uploaded files could not be verified.')
            }
            if (new Date(row.expires_at).getTime() < Date.now()) {
              throw new HttpError(400, 'One or more uploaded files have expired. Please re-upload them.')
            }
            linkAttachment.run(requestId, createdAt, row.id)
            attachments.push({
              id: row.id,
              original_name: row.original_name,
              kind: row.kind,
              mime_type: row.mime_type,
              size_bytes: row.size_bytes,
            })
          }

          // 5. Status history.
          db.prepare(
            `INSERT INTO quotation_status_history (request_id, status, note, changed_by, created_at)
             VALUES (?, 'New', ?, ?, ?)`,
          ).run(requestId, 'Quotation request submitted via Project Builder.', 'customer', createdAt)

          return {
            id: requestId,
            reference,
            createdAt,
            pricingVersion: pricing.version,
            services: serviceRecords,
            attachments,
            pricingStatus: pricing.status || 'UNAPPROVED',
          }
        })
      } catch (error) {
        if (error instanceof HttpError) {
          res.status(error.status).json({ error: error.message })
          return
        }
        throw error
      }

      const record = {
        id: created.id,
        reference: created.reference,
        createdAt,
        customer: {
          fullName: customer.name,
          email: customer.email,
          phone: customer.phone,
          company: customer.company || '',
        },
        projectType: body.projectType,
        details,
        services: created.services,
        estimate,
        pricingVersion: pricing.version,
        attachments: created.attachments,
      }

      // Emails never block or invalidate a stored request: failures are
      // recorded in email_notifications for the admin dashboard.
      let notifications = { configured: false, results: [] }
      try {
        notifications = await sendQuotationNotifications(db, record, { env, logger })
      } catch (error) {
        logger.warn?.(`[email] Notification dispatch failed: ${error?.message || error}`)
        notifications = { configured: false, results: [], error: 'Notification dispatch failed.' }
      }

      const confirmationServices = created.services.map((service) => ({
        key: service.key,
        label: service.label,
      }))

      res.status(201).json({
        reference: created.reference,
        createdAt,
        projectType: body.projectType,
        projectTypeLabel: describeProjectType(body.projectType),
        services: confirmationServices,
        location: details.location,
        customerName: customer.name,
        customerEmail: customer.email,
        estimate: {
          currency: 'KES',
          total: estimate.total,
          totalHigh: estimate.totalHigh,
          hasRange: estimate.hasRange,
          manualAssessmentRequired: estimate.manualAssessmentRequired,
          manualReviewRequired: estimate.manualReviewRequired,
          baseCost: estimate.baseCost,
          baseCostHigh: estimate.baseCostHigh,
          contingencyApplied: estimate.contingency.applied,
          contingencyAmount: estimate.contingency.amount,
          contingencyAmountHigh: estimate.contingency.amountHigh,
          vatEnabled: estimate.vat.enabled,
          vatAmount: estimate.vat.amount,
          vatAmountHigh: estimate.vat.amountHigh,
          vatRate: estimate.vat.rate,
          subtotal: estimate.subtotal,
          subtotalHigh: estimate.subtotalHigh,
          pricingVersion: estimate.pricingVersion,
          pricingStatus: estimate.pricingStatus,
        },
        emailsConfigured: notifications.configured,
        pricingVersion: created.pricingVersion,
      })
    }),
  )

  // Public confirmation lookup: non-sensitive summary only, no customer PII.
  app.get(
    '/api/builder/quotes/:reference',
    asyncHandler(async (req, res) => {
      const reference = clean(req.params.reference).toUpperCase()
      if (!REFERENCE_RE.test(reference)) throw new HttpError(404, 'Quotation request not found.')
      const row = db
        .prepare(
          `SELECT reference, project_type, status, specifications_json, estimate_json, created_at
           FROM quotation_requests WHERE reference = ?`,
        )
        .get(reference)
      if (!row) throw new HttpError(404, 'Quotation request not found.')
      const specs = parseJson(row.specifications_json, {})
      const estimate = parseJson(row.estimate_json, {})
      res.json({
        reference: row.reference,
        createdAt: row.created_at,
        projectType: row.project_type,
        projectTypeLabel: describeProjectType(row.project_type),
        services: (Array.isArray(specs.services) ? specs.services : []).map((key) => ({
          key,
          label: SERVICE_LABELS[key] || key,
        })),
        location: specs.details?.location || '',
        estimate: {
          currency: 'KES',
          total: estimate.total ?? 0,
          totalHigh: estimate.totalHigh ?? 0,
          hasRange: Boolean(estimate.hasRange),
          manualAssessmentRequired: Boolean(estimate.manualAssessmentRequired),
        },
      })
    }),
  )

  /* --------------------------------------------------------------------- */
  /* Admin authentication                                                  */
  /* --------------------------------------------------------------------- */

  app.post(
    '/api/admin/login',
    loginLimiter,
    asyncHandler(async (req, res) => {
      const email = clean(req.body?.email).toLowerCase()
      const password = typeof req.body?.password === 'string' ? req.body.password : ''
      if (!email || !password) {
        throw new HttpError(400, 'Email and password are required.')
      }
      const user = db
        .prepare('SELECT * FROM admin_users WHERE email = ? COLLATE NOCASE AND is_active = 1')
        .get(email)
      const ok = user ? verifyPassword(password, user.password_hash) : false
      if (!ok) {
        // Generic error + small constant delay to slow enumeration.
        await new Promise((resolveDelay) => setTimeout(resolveDelay, 120))
        throw new HttpError(401, 'Invalid email or password.')
      }
      const session = createAdminSession(db, Number(user.id))
      db.prepare('UPDATE admin_users SET last_login_at = ? WHERE id = ?').run(nowIso(), user.id)
      res.setHeader(
        'Set-Cookie',
        buildSessionCookie(session.token, session.maxAgeSeconds, {
          secure: isSecureRequest(req, env),
        }),
      )
      res.json({
        admin: {
          id: Number(user.id),
          email: user.email,
          name: user.name || '',
          role: user.role,
        },
      })
    }),
  )

  app.get(
    '/api/admin/me',
    requireAdmin(db),
    asyncHandler(async (req, res) => {
      res.json({ admin: req.admin })
    }),
  )

  app.post(
    '/api/admin/logout',
    asyncHandler(async (req, res) => {
      deleteSessionByToken(db, getSessionToken(req))
      res.setHeader('Set-Cookie', buildClearedSessionCookie({ secure: isSecureRequest(req, env) }))
      res.json({ ok: true })
    }),
  )

  /* --------------------------------------------------------------------- */
  /* Admin quotation dashboard                                             */
  /* --------------------------------------------------------------------- */

  app.get(
    '/api/admin/quotes',
    requireAdmin(db),
    asyncHandler(async (req, res) => {
      const search = clean(req.query.search).slice(0, 120)
      const status = clean(req.query.status)
      const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1)
      const pageSize = Math.min(50, Math.max(5, Number.parseInt(req.query.pageSize, 10) || 20))

      const where = []
      const params = []
      if (search) {
        where.push(
          '(q.reference LIKE ? COLLATE NOCASE OR q.customer_name LIKE ? COLLATE NOCASE OR q.customer_email LIKE ? COLLATE NOCASE OR q.customer_company LIKE ? COLLATE NOCASE)',
        )
        const like = `%${search}%`
        params.push(like, like, like, like)
      }
      if (status && QUOTATION_STATUSES.includes(status)) {
        where.push('q.status = ?')
        params.push(status)
      }
      const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : ''
      const total = Number(
        db.prepare(`SELECT COUNT(*) AS count FROM quotation_requests q ${whereSql}`).get(...params).count,
      )
      const rows = db
        .prepare(
          `SELECT q.id, q.reference, q.customer_name, q.customer_email, q.customer_company, q.project_type,
                  q.status, q.total, q.total_high, q.manual_review_required, q.created_at, q.updated_at,
                  q.pricing_version, q.estimate_json
           FROM quotation_requests q ${whereSql}
           ORDER BY q.created_at DESC, q.id DESC
           LIMIT ? OFFSET ?`,
        )
        .all(...params, pageSize, (page - 1) * pageSize)

      const serviceLookup = db.prepare(
        'SELECT label FROM quotation_services WHERE request_id = ? ORDER BY id ASC',
      )
      const items = rows.map((row) => {
        const estimate = parseJson(row.estimate_json, {})
        return {
          id: Number(row.id),
          reference: row.reference,
          customerName: row.customer_name,
          customerEmail: row.customer_email,
          customerCompany: row.customer_company || '',
          projectType: row.project_type,
          projectTypeLabel: describeProjectType(row.project_type),
          services: serviceLookup.all(row.id).map((entry) => entry.label),
          status: row.status,
          total: Number(row.total),
          totalHigh: Number(row.total_high),
          hasRange: Boolean(estimate.hasRange),
          manualAssessmentRequired: Boolean(estimate.manualAssessmentRequired),
          manualReviewRequired: Boolean(Number(row.manual_review_required)),
          createdAt: row.created_at,
          updatedAt: row.updated_at,
          pricingVersion: row.pricing_version,
        }
      })

      res.json({ items, total, page, pageSize, pages: Math.max(1, Math.ceil(total / pageSize)) })
    }),
  )

  app.get(
    '/api/admin/quotes/:id',
    requireAdmin(db),
    asyncHandler(async (req, res) => {
      const id = Number.parseInt(req.params.id, 10)
      if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, 'Invalid request id.')
      const row = db.prepare('SELECT * FROM quotation_requests WHERE id = ?').get(id)
      if (!row) throw new HttpError(404, 'Quotation request not found.')

      const services = db
        .prepare('SELECT * FROM quotation_services WHERE request_id = ? ORDER BY id ASC')
        .all(id)
        .map((service) => ({
          key: service.service_key,
          label: service.label,
          specifications: parseJson(service.specifications_json, []),
          lineItems: parseJson(service.line_items_json, []),
          unquotedItems: parseJson(service.unquoted_items_json, []),
          incompleteReasons: parseJson(service.incomplete_reasons_json, []),
          subtotal: Number(service.subtotal),
          subtotalHigh: Number(service.subtotal_high),
          manualReviewRequired: Boolean(Number(service.manual_review_required)),
        }))

      const attachments = db
        .prepare(
          `SELECT id, original_name, mime_type, kind, size_bytes, status, created_at
           FROM quotation_attachments WHERE request_id = ? ORDER BY created_at ASC`,
        )
        .all(id)
        .map((file) => ({
          id: file.id,
          originalName: file.original_name,
          mimeType: file.mime_type,
          kind: file.kind,
          sizeBytes: Number(file.size_bytes),
          status: file.status,
          createdAt: file.created_at,
          downloadUrl: `/api/admin/attachments/${file.id}`,
        }))

      const history = db
        .prepare(
          `SELECT status, note, changed_by, created_at FROM quotation_status_history
           WHERE request_id = ? ORDER BY created_at ASC, id ASC`,
        )
        .all(id)

      const notifications = db
        .prepare(
          `SELECT kind, recipient, subject, status, error, created_at, sent_at
           FROM email_notifications WHERE request_id = ? ORDER BY created_at ASC, id ASC`,
        )
        .all(id)

      res.json({
        request: {
          id: Number(row.id),
          reference: row.reference,
          status: row.status,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
          projectType: row.project_type,
          projectTypeLabel: describeProjectType(row.project_type),
          details: {
            location: row.location,
            address: row.address,
            budget: row.budget_range || '',
            notes: row.notes || '',
          },
          customer: {
            fullName: row.customer_name,
            email: row.customer_email,
            phone: row.customer_phone,
            company: row.customer_company || '',
          },
          pricingVersion: row.pricing_version,
          pricingSnapshot: parseJson(row.pricing_snapshot_json, null),
          estimate: parseJson(row.estimate_json, null),
          manualReviewReasons: parseJson(row.manual_review_reasons_json, []),
          services,
          attachments,
          history,
          notifications,
        },
      })
    }),
  )

  app.patch(
    '/api/admin/quotes/:id/status',
    requireAdmin(db, { role: 'admin' }),
    asyncHandler(async (req, res) => {
      const id = Number.parseInt(req.params.id, 10)
      if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, 'Invalid request id.')
      const status = clean(req.body?.status)
      const note = clean(req.body?.note).slice(0, 1000)
      if (!QUOTATION_STATUSES.includes(status)) {
        throw new HttpError(422, 'Please choose a valid status.')
      }
      const row = db.prepare('SELECT id, status FROM quotation_requests WHERE id = ?').get(id)
      if (!row) throw new HttpError(404, 'Quotation request not found.')
      const now = nowIso()
      withTransaction(db, () => {
        db.prepare('UPDATE quotation_requests SET status = ?, updated_at = ? WHERE id = ?').run(status, now, id)
        db.prepare(
          `INSERT INTO quotation_status_history (request_id, status, note, changed_by, created_at)
           VALUES (?, ?, ?, ?, ?)`,
        ).run(id, status, note || null, req.admin.email, now)
      })
      res.json({ ok: true, status })
    }),
  )

  app.get(
    '/api/admin/attachments/:id',
    requireAdmin(db),
    asyncHandler(async (req, res) => {
      const row = db.prepare('SELECT * FROM quotation_attachments WHERE id = ?').get(req.params.id)
      if (!row || !row.request_id || row.status !== 'attached') {
        throw new HttpError(404, 'Attachment not found.')
      }
      const allowedMimes = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
      if (!allowedMimes.has(row.mime_type)) throw new HttpError(415, 'Unsupported attachment type.')
      const filePath = attachmentPath(uploadsDir, row.stored_name)
      if (!existsSync(filePath)) throw new HttpError(404, 'Attachment file is missing.')
      const asciiName = row.original_name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')
      res.setHeader('Content-Type', row.mime_type)
      res.setHeader('Content-Length', String(row.size_bytes))
      res.setHeader('Content-Disposition', `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(row.original_name)}`)
      res.setHeader('Cache-Control', 'private, no-store')
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.sendFile(filePath)
    }),
  )

  /* --------------------------------------------------------------------- */
  /* Admin pricing configuration                                           */
  /* --------------------------------------------------------------------- */

  app.get(
    '/api/admin/pricing',
    requireAdmin(db),
    asyncHandler(async (req, res) => {
      const active = publicPricing(getActivePricingConfig(db))
      const versions = db
        .prepare(
          `SELECT id, version, label, status, source, created_by, created_at, is_active
           FROM pricing_configs ORDER BY id DESC LIMIT 50`,
        )
        .all()
        .map((row) => ({
          id: Number(row.id),
          version: row.version,
          label: row.label || '',
          status: row.status,
          source: row.source,
          createdBy: row.created_by || '',
          createdAt: row.created_at,
          isActive: Boolean(Number(row.is_active)),
        }))
      res.json({ active, versions })
    }),
  )

  app.post(
    '/api/admin/pricing',
    requireAdmin(db, { role: 'admin' }),
    asyncHandler(async (req, res) => {
      const incoming = req.body?.config
      const label = clean(req.body?.label).slice(0, 160)
      if (!incoming || typeof incoming !== 'object') throw new HttpError(400, 'Pricing configuration is required.')
      const config = normalisePricingConfig(incoming)
      const errors = validatePricingConfig(config)
      if (errors.length > 0) {
        res.status(422).json({ error: 'The pricing configuration is invalid.', details: errors })
        return
      }
      const duplicate = db.prepare('SELECT id FROM pricing_configs WHERE version = ?').get(config.version)
      if (duplicate) {
        throw new HttpError(409, 'A pricing version with that identifier already exists. Use a new version identifier.')
      }
      const createdAt = nowIso()
      let id
      withTransaction(db, () => {
        db.prepare('UPDATE pricing_configs SET is_active = 0').run()
        const inserted = db
          .prepare(
            `INSERT INTO pricing_configs (version, label, status, config_json, source, created_by, created_at, is_active)
             VALUES (?, ?, ?, ?, 'admin', ?, ?, 1)`,
          )
          .run(
            config.version,
            label || 'Admin update',
            config.status || 'UNAPPROVED',
            JSON.stringify(config),
            req.admin.email,
            createdAt,
          )
        id = Number(inserted.lastInsertRowid)
      })
      res.status(201).json({ id, active: config })
    }),
  )

  app.post(
    '/api/admin/pricing/:id/activate',
    requireAdmin(db, { role: 'admin' }),
    asyncHandler(async (req, res) => {
      const id = Number.parseInt(req.params.id, 10)
      if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, 'Invalid pricing version.')
      const row = db.prepare('SELECT * FROM pricing_configs WHERE id = ?').get(id)
      if (!row) throw new HttpError(404, 'Pricing version not found.')
      withTransaction(db, () => {
        db.prepare('UPDATE pricing_configs SET is_active = 0').run()
        db.prepare('UPDATE pricing_configs SET is_active = 1 WHERE id = ?').run(id)
      })
      res.json({ ok: true, active: JSON.parse(row.config_json) })
    }),
  )

  // Unknown API routes never fall through to the HTML app shell.
  app.use('/api', (req, res) => {
    res.status(404).json({ error: 'Not found.' })
  })

  /* --------------------------------------------------------------------- */
  /* Static site hosting (production / preview)                            */
  /* --------------------------------------------------------------------- */

  const distDir = resolve(ROOT, 'dist')
  const hasDist = serveDist && existsSync(resolve(distDir, 'index.html'))
  const PAGE_ROUTES = ['/', '/about', '/services', '/projects', '/contact', '/builder', '/admin', '/quote']

  if (hasDist) {
    // Strip trailing slashes before any asset loads (portable './' build base).
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next()
      if (/^\/(about|services|projects|contact|builder|admin|quote)\/+$/.test(req.path)) {
        const queryIndex = req.originalUrl.indexOf('?')
        const query = queryIndex >= 0 ? req.originalUrl.slice(queryIndex) : ''
        res.redirect(301, req.path.replace(/\/+$/, '') + query)
        return
      }
      next()
    })
    app.use(
      express.static(distDir, {
        index: false,
        redirect: false,
        setHeaders(res, filePath) {
          if (/[\\/]assets[\\/]/.test(filePath)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
          }
        },
      }),
    )
    app.get(PAGE_ROUTES, (req, res, next) => {
      res.setHeader('Cache-Control', 'no-cache')
      res.sendFile(resolve(distDir, 'index.html'), (error) => {
        if (error) next(error)
      })
    })
    // SPA fallback for any other HTML navigation (never for missing files).
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next()
      if (req.path.startsWith('/api')) return next()
      if (/\.[a-zA-Z0-9]+$/.test(req.path)) return next()
      if (!req.accepts('html')) return next()
      res.setHeader('Cache-Control', 'no-cache')
      res.sendFile(resolve(distDir, 'index.html'), (error) => {
        if (error) next(error)
      })
    })
  }

  /* --------------------------------------------------------------------- */
  /* Error handling                                                        */
  /* --------------------------------------------------------------------- */

  // eslint-disable-next-line no-unused-vars
  app.use((error, req, res, next) => {
    if (res.headersSent) return
    if (error instanceof UploadValidationError) {
      res.status(error.status || 400).json({ error: error.message })
      return
    }
    if (error instanceof multer.MulterError) {
      const { maxFileSizeMb } = resolveUploadLimits(env)
      if (error.code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({ error: `Each file must be ${maxFileSizeMb} MB or smaller.` })
      } else if (error.code === 'LIMIT_FILE_COUNT' || error.code === 'LIMIT_UNEXPECTED_FILE') {
        res.status(400).json({ error: 'Upload one file per request using the “file” field.' })
      } else {
        res.status(400).json({ error: 'The upload could not be processed.' })
      }
      return
    }
    if (error instanceof HttpError) {
      const payload = { error: error.message }
      if (error.details !== undefined) payload.details = error.details
      res.status(error.status).json(payload)
      return
    }
    if (error?.type === 'entity.parse.failed' || error instanceof SyntaxError) {
      res.status(400).json({ error: 'Invalid JSON request body.' })
      return
    }
    if (error?.type === 'entity.too.large') {
      res.status(413).json({ error: 'Request body is too large.' })
      return
    }
    logger.error?.(`[server] Unhandled error on ${req.method} ${req.path}:`, error)
    res.status(500).json({ error: 'Something went wrong. Please try again.' })
  })

  return {
    app,
    context,
    db,
    uploadsDir,
    close() {
      clearInterval(cleanupTimer)
      context.close()
    },
  }
}

/* ----------------------------------------------------------------------- */
/* CLI entry point                                                          */
/* ----------------------------------------------------------------------- */

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isMain) {
  const port = Number.parseInt(process.env.PORT || '8787', 10) || 8787
  const host = process.env.HOST || '0.0.0.0'
  const instance = createApp()
  const server = instance.app.listen(port, host, () => {
    const mail = resolveMailConfig(process.env)
    console.log(`[renocon] Project Builder server listening on http://localhost:${port}`)
    console.log(`[renocon] Database + private uploads: ${instance.context.dataDir}`)
    if (!mail.configured) {
      console.log(
        `[renocon] Email delivery is NOT configured (missing: ${mail.missing.join(', ')}). Quotation requests are stored and email attempts recorded as not_configured.`,
      )
    }
  })
  const shutdown = () => {
    server.close(() => {
      instance.close()
      process.exit(0)
    })
    setTimeout(() => process.exit(0), 2000).unref()
  }
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
}
