import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, existsSync, readdirSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApp } from '../server/index.mjs'
import { createAdminUser } from '../server/auth.mjs'

const PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6360000002000154a24f5d0000000049454e44ae426082',
  'hex',
)
const PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n', 'ascii')

let dataDir
let instance
let server
let base
let adminCookie

const ADMIN = { email: 'admin@test.local', password: 'supersecretpassword123', name: 'Test Admin' }

function kitchenConfig(overrides = {}) {
  return {
    layout: 'straight',
    measurementMode: 'advanced',
    simple: { cabinetLength: '', worktopArea: '' },
    advanced: { baseLength: '3', wallLength: '2', tallLength: '1', worktopArea: '4', drawerUnits: '2' },
    cabinetMaterial: 'melamine',
    worktopMaterial: 'granite',
    additions: [],
    notes: 'Test kitchen',
    ...overrides,
  }
}

function validSubmission(overrides = {}) {
  return {
    projectType: 'residential',
    services: ['kitchens'],
    configs: { kitchens: kitchenConfig() },
    details: { location: 'Nairobi', address: 'Westlands', budget: 'KES 200,000 – 500,000', notes: 'Test project' },
    customer: { name: 'Jane Test', email: 'jane@example.com', phone: '+254 700 000000', company: 'Test Co' },
    attachments: [],
    ...overrides,
  }
}

async function request(path, { method = 'GET', headers = {}, body, rawBody } = {}) {
  const init = { method, headers: { ...headers } }
  if (body !== undefined) {
    init.headers['content-type'] = init.headers['content-type'] || 'application/json'
    init.body = JSON.stringify(body)
  } else if (rawBody !== undefined) {
    init.body = rawBody
  }
  const response = await fetch(`${base}${path}`, init)
  const type = response.headers.get('content-type') || ''
  let payload = null
  if (type.includes('application/json')) payload = await response.json()
  else payload = await response.text()
  return { status: response.status, headers: response.headers, body: payload }
}

async function uploadBuffer(buffer, filename, mime) {
  const form = new FormData()
  form.append('file', new Blob([buffer], { type: mime }), filename)
  const response = await fetch(`${base}/api/builder/uploads`, { method: 'POST', body: form })
  return { status: response.status, body: await response.json() }
}

before(async () => {
  dataDir = mkdtempSync(join(tmpdir(), 'renocon-api-test-'))
  const env = { ...process.env, DATA_DIR: dataDir, NODE_ENV: 'test' }
  // Explicitly clear SMTP config so email delivery records not_configured.
  for (const key of ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM', 'MAIL_HOST', 'MAIL_FROM', 'QUOTE_NOTIFICATION_EMAIL']) {
    delete env[key]
  }
  instance = createApp({
    dataDir,
    env,
    serveDist: false,
    logger: { warn() {}, error() {}, info() {} },
  })
  server = await new Promise((resolve) => {
    const listening = instance.app.listen(0, '127.0.0.1', () => resolve(listening))
  })
  base = `http://127.0.0.1:${server.address().port}`
  createAdminUser(instance.db, ADMIN)
  const login = await request('/api/admin/login', {
    method: 'POST',
    body: { email: ADMIN.email, password: ADMIN.password },
  })
  assert.equal(login.status, 200)
  adminCookie = login.headers.get('set-cookie').split(';')[0]
})

after(async () => {
  await new Promise((resolve) => server.close(resolve))
  instance.close()
  rmSync(dataDir, { recursive: true, force: true })
})

test('health, builder config and private storage defaults', async () => {
  const health = await request('/api/health')
  assert.equal(health.status, 200)
  assert.equal(health.body.ok, true)

  const config = await request('/api/builder/config')
  assert.equal(config.status, 200)
  assert.equal(config.body.pricing.status, 'UNAPPROVED')
  assert.equal(config.body.pricing.vat.enabled, false)
  assert.equal(config.body.limits.maxFiles, 8)
  assert.equal(config.body.limits.maxFileSizeMb, 10)
  assert.equal(config.body.emailConfigured, false)
  assert.deepEqual(config.body.acceptedTypes, ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
  assert.equal(JSON.stringify(config.body).includes('password'), false)

  // Upload directory lives outside the web root and files are private.
  const uploadsDir = join(dataDir, 'uploads')
  assert.ok(existsSync(uploadsDir))
  const mode = statSync(uploadsDir).mode & 0o777
  assert.equal(mode & 0o077, 0)
})

test('uploads validate magic bytes, size/type limits, token-protected delete and are not publicly served', async () => {
  const png = await uploadBuffer(PNG, 'plan.png', 'image/png')
  assert.equal(png.status, 201)
  assert.equal(png.body.file.kind, 'image')
  assert.equal(png.body.file.type, 'image/png')
  assert.equal(png.body.file.name, 'plan.png')
  assert.ok(png.body.file.id && png.body.file.token)

  const pdf = await uploadBuffer(PDF, 'drawing.pdf', 'application/pdf')
  assert.equal(pdf.status, 201)
  assert.equal(pdf.body.file.kind, 'pdf')

  // File type is derived from content, not the client-provided MIME.
  const disguised = await uploadBuffer(Buffer.from('not a real png'), 'evil.png', 'image/png')
  assert.equal(disguised.status, 400)
  assert.match(disguised.body.error, /valid|supported|image|file/i)

  const html = await uploadBuffer(Buffer.from('<html><script>alert(1)</script></html>'), 'x.html', 'text/html')
  assert.equal(html.status, 400)

  // Pending upload cannot be deleted without the matching token.
  const forbidden = await request(`/api/builder/uploads/${png.body.file.id}`, {
    method: 'DELETE',
    headers: { 'X-Upload-Token': 'wrong-token' },
  })
  assert.equal(forbidden.status, 403)

  // Uploaded files are not exposed through any public path.
  const direct = await fetch(`${base}/uploads/${png.body.file.id}`)
  assert.equal(direct.status, 404)
  const directFiles = await fetch(`${base}/data/uploads/${png.body.file.id}`)
  assert.equal(directFiles.status, 404)

  // Correct token removes the pending upload.
  const removed = await request(`/api/builder/uploads/${pdf.body.file.id}`, {
    method: 'DELETE',
    headers: { 'X-Upload-Token': pdf.body.file.token },
  })
  assert.equal(removed.status, 200)

  // On-disk files are private (0600).
  const files = readdirSync(join(dataDir, 'uploads'))
  assert.ok(files.length >= 1)
  for (const file of files) {
    assert.equal(statSync(join(dataDir, 'uploads', file)).mode & 0o077, 0)
  }
})

test('quotation submission is server-authoritative, generates reference, preserves snapshot and records not_configured email', async () => {
  const upload = await uploadBuffer(PNG, 'kitchen-reference.png', 'image/png')
  assert.equal(upload.status, 201)

  // Client supplies a fake total; the server must ignore it.
  const response = await request('/api/builder/quotes', {
    method: 'POST',
    body: validSubmission({
      attachments: [{ id: upload.body.file.id, token: upload.body.file.token }],
      estimate: { total: 1, totalHigh: 1 },
      total: 1,
    }),
  })
  assert.equal(response.status, 201)
  assert.match(response.body.reference, /^REN-\d{4}-00001$/)
  assert.equal(response.body.estimate.total, 338000)
  assert.equal(response.body.estimate.totalHigh, 338000)
  assert.equal(response.body.estimate.pricingVersion, '2026.1-provisional')
  assert.equal(response.body.estimate.pricingStatus, 'UNAPPROVED')
  assert.equal(response.body.emailsConfigured, false)
  assert.equal(response.body.customerEmail, 'jane@example.com')

  const row = instance.db
    .prepare('SELECT * FROM quotation_requests WHERE reference = ?')
    .get(response.body.reference)
  assert.equal(Number(row.total), 338000)
  assert.equal(row.pricing_version, '2026.1-provisional')
  const snapshot = JSON.parse(row.pricing_snapshot_json)
  assert.equal(snapshot.version, '2026.1-provisional')
  assert.equal(snapshot.status, 'UNAPPROVED')
  const estimate = JSON.parse(row.estimate_json)
  assert.equal(estimate.total, 338000)

  // Attachment is linked to the request with status attached, and its stored name is not the original name.
  const attachment = instance.db.prepare('SELECT * FROM quotation_attachments WHERE id = ?').get(upload.body.file.id)
  assert.equal(attachment.status, 'attached')
  assert.equal(attachment.request_id, Number(row.id))
  assert.notEqual(attachment.stored_name, 'kitchen-reference.png')
  // Stored file exists inside private uploads dir.
  assert.ok(existsSync(join(dataDir, 'uploads', attachment.stored_name)))

  // Email records exist and truthfully say not_configured (no fake delivery).
  const emails = instance.db.prepare('SELECT kind, status, error FROM email_notifications WHERE request_id = ?').all(Number(row.id))
  assert.equal(emails.length, 2)
  assert.deepEqual(emails.map((e) => e.kind).sort(), ['customer_ack', 'internal'])
  assert.ok(emails.every((e) => e.status === 'not_configured'))

  // Re-using an already attached upload is rejected.
  const reuse = await request('/api/builder/quotes', {
    method: 'POST',
    body: validSubmission({
      attachments: [{ id: upload.body.file.id, token: upload.body.file.token }],
    }),
  })
  assert.equal(reuse.status, 400)
  assert.match(reuse.body.error, /no longer available/i)

  // A linked upload cannot be deleted through the pending delete endpoint.
  const deleteLinked = await request(`/api/builder/uploads/${upload.body.file.id}`, {
    method: 'DELETE',
    headers: { 'X-Upload-Token': upload.body.file.token },
  })
  assert.equal(deleteLinked.status, 409)
})

test('submission validation returns per-field errors and stores nothing', async () => {
  const before = Number(instance.db.prepare('SELECT COUNT(*) AS c FROM quotation_requests').get().c)
  const response = await request('/api/builder/quotes', {
    method: 'POST',
    body: {
      projectType: 'spaceship',
      services: ['kitchens', 'kitchens'],
      configs: { kitchens: { layout: 'bogus' } },
      details: { location: '', address: '' },
      customer: { name: 'J', email: 'not-an-email', phone: '123' },
      attachments: [{ id: 'missing', token: 'nope' }],
    },
  })
  assert.equal(response.status, 422)
  assert.equal(response.body.error, 'Please review the highlighted information and try again.')
  assert.ok(response.body.fieldErrors.projectType)
  assert.ok(response.body.fieldErrors.services)
  assert.ok(response.body.fieldErrors['configs.kitchens'])
  assert.ok(response.body.fieldErrors['details.location'])
  assert.ok(response.body.fieldErrors['details.address'])
  assert.ok(response.body.fieldErrors['customer.name'])
  assert.ok(response.body.fieldErrors['customer.email'])
  assert.ok(response.body.fieldErrors['customer.phone'])
  assert.equal(response.status, 422)

  const badService = await request('/api/builder/quotes', {
    method: 'POST',
    body: validSubmission({ services: ['plumbing'] }),
  })
  assert.equal(badService.status, 422)
  assert.ok(badService.body.fieldErrors.services)

  // Wrong upload token fails atomically (request not stored).
  const upload = await uploadBuffer(PNG, 'atomic.png', 'image/png')
  const badToken = await request('/api/builder/quotes', {
    method: 'POST',
    body: validSubmission({ attachments: [{ id: upload.body.file.id, token: 'wrong' }] }),
  })
  assert.equal(badToken.status, 403)
  assert.match(badToken.body.error, /verified|available/i)
  // The rejected upload stays pending for a corrected submission.
  const pendingAfter = instance.db.prepare('SELECT status, request_id FROM quotation_attachments WHERE id = ?').get(upload.body.file.id)
  assert.equal(pendingAfter.status, 'pending')
  assert.equal(pendingAfter.request_id, null)

  const afterCount = Number(instance.db.prepare('SELECT COUNT(*) AS c FROM quotation_requests').get().c)
  assert.equal(afterCount, before)

  // Invalid JSON is a 400, not a crash.
  const badJson = await request('/api/builder/quotes', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    rawBody: '{not json',
  })
  assert.equal(badJson.status, 400)
})

test('public confirmation endpoint exposes non-PII summary only', async () => {
  const submit = await request('/api/builder/quotes', {
    method: 'POST',
    body: validSubmission({
      customer: { name: 'Private Person', email: 'private@example.com', phone: '+254 711 222333', company: 'Secret Ltd' },
    }),
  })
  assert.equal(submit.status, 201)
  const ref = submit.body.reference

  const confirmation = await request(`/api/builder/quotes/${ref}`)
  assert.equal(confirmation.status, 200)
  assert.equal(confirmation.body.reference, ref)
  assert.equal(confirmation.body.estimate.total, 338000)
  assert.equal(confirmation.body.projectTypeLabel, 'Residential')
  assert.deepEqual(confirmation.body.services, [{ key: 'kitchens', label: 'Kitchens' }])
  const serialised = JSON.stringify(confirmation.body)
  assert.equal(serialised.includes('Private Person'), false)
  assert.equal(serialised.includes('private@example.com'), false)
  assert.equal(serialised.includes('222333'), false)
  assert.equal(serialised.includes('Secret Ltd'), false)
  assert.equal(confirmation.body.customerEmail, undefined)

  const missing = await request('/api/builder/quotes/REN-2026-99999')
  assert.equal(missing.status, 404)
  const garbage = await request('/api/builder/quotes/not-a-reference')
  assert.equal(garbage.status, 404)
})

test('manual assessment requests are stored with zero total and manual review flags', async () => {
  const empty = createEmptyKitchen()
  const submit = await request('/api/builder/quotes', {
    method: 'POST',
    body: validSubmission({
      services: ['fitouts'],
      configs: {
        fitouts: {
          propertyType: 'residential',
          areas: ['reception'],
          needsMeasure: false,
          floorAreaSqm: '120',
          rooms: '4',
          drawingsAvailable: 'unknown',
          finishLevel: 'premium',
          notes: '',
        },
      },
    }),
  })
  assert.equal(submit.status, 201)
  assert.equal(submit.body.estimate.manualAssessmentRequired, true)
  assert.equal(submit.body.estimate.total, 0)
  assert.equal(submit.body.estimate.manualReviewRequired, true)
  const row = instance.db.prepare('SELECT * FROM quotation_requests WHERE reference = ?').get(submit.body.reference)
  assert.equal(Number(row.manual_review_required), 1)
  assert.equal(Number(row.total), 0)
  assert.ok(JSON.parse(row.manual_review_reasons_json).some((reason) => reason.includes('Residential')))
})

function createEmptyKitchen() {
  return {
    layout: '',
    measurementMode: '',
    simple: { cabinetLength: '', worktopArea: '' },
    advanced: { baseLength: '', wallLength: '', tallLength: '', worktopArea: '', drawerUnits: '' },
    cabinetMaterial: '',
    worktopMaterial: '',
    additions: [],
    notes: '',
  }
}

test('concurrent submissions produce unique sequential references', async () => {
  const count = 5
  const responses = await Promise.all(
    Array.from({ length: count }, (_, index) =>
      request('/api/builder/quotes', {
        method: 'POST',
        body: validSubmission({
          customer: {
            name: `Concurrent ${index}`,
            email: `concurrent${index}@example.com`,
            phone: '+254 700 000001',
            company: '',
          },
          details: { location: 'Nairobi', address: `Plot ${index}`, budget: '', notes: '' },
        }),
      }),
    ),
  )
  assert.ok(responses.every((response) => response.status === 201))
  const references = responses.map((response) => response.body.reference)
  assert.equal(new Set(references).size, count)
  for (const ref of references) assert.match(ref, /^REN-\d{4}-\d{5}$/)
  const sequences = references
    .map((ref) => Number(ref.split('-')[2]))
    .sort((a, b) => a - b)
  for (let index = 1; index < sequences.length; index += 1) {
    assert.ok(sequences[index] > sequences[index - 1])
  }
})

test('admin authentication protects every admin endpoint and sessions can be revoked', async () => {
  assert.equal((await request('/api/admin/quotes')).status, 401)
  assert.equal((await request('/api/admin/pricing')).status, 401)
  assert.equal((await request('/api/admin/me')).status, 401)

  // No hardcoded default credentials.
  const defaultGuess = await request('/api/admin/login', {
    method: 'POST',
    body: { email: 'admin@renocon.biz', password: 'admin' },
  })
  assert.equal(defaultGuess.status, 401)

  const wrong = await request('/api/admin/login', {
    method: 'POST',
    body: { email: ADMIN.email, password: 'wrong-password' },
  })
  assert.equal(wrong.status, 401)

  const login = await request('/api/admin/login', {
    method: 'POST',
    body: { email: ADMIN.email, password: ADMIN.password },
  })
  assert.equal(login.status, 200)
  const setCookie = login.headers.get('set-cookie')
  assert.match(setCookie, /renocon_admin_session=/)
  assert.match(setCookie, /HttpOnly/i)
  assert.match(setCookie, /SameSite=Strict/i)
  assert.match(setCookie, /Path=\/api\/admin/i)

  const cookie = setCookie.split(';')[0]
  const me = await request('/api/admin/me', { headers: { cookie } })
  assert.equal(me.status, 200)
  assert.equal(me.body.admin.email, ADMIN.email)
  assert.equal(JSON.stringify(me.body).includes('password_hash'), false)

  const logout = await request('/api/admin/logout', { method: 'POST', headers: { cookie } })
  assert.equal(logout.status, 200)
  const afterLogout = await request('/api/admin/me', { headers: { cookie } })
  assert.equal(afterLogout.status, 401)
})

test('admin request list supports search and status filter; detail, status update, history and secure attachment download work', async () => {
  const upload = await uploadBuffer(PDF, 'floor-plan.pdf', 'application/pdf')
  assert.equal(upload.status, 201)
  const submit = await request('/api/builder/quotes', {
    method: 'POST',
    body: validSubmission({
      attachments: [{ id: upload.body.file.id, token: upload.body.file.token }],
      customer: { name: 'Admin Target', email: 'admin-target@example.com', phone: '+254 722 333444', company: 'Target Builders' },
    }),
  })
  assert.equal(submit.status, 201)
  const ref = submit.body.reference

  const list = await request(`/api/admin/quotes?search=${encodeURIComponent(ref)}`, {
    headers: { cookie: adminCookie },
  })
  assert.equal(list.status, 200)
  assert.equal(list.body.total, 1)
  const item = list.body.items[0]
  assert.equal(item.reference, ref)
  assert.equal(item.customerName, 'Admin Target')
  assert.equal(item.customerCompany, 'Target Builders')
  assert.equal(item.total, 338000)
  assert.equal(item.status, 'New')
  assert.deepEqual(item.services, ['Kitchens'])
  assert.equal(item.projectTypeLabel, 'Residential')

  // Search by customer name and company.
  const byName = await request('/api/admin/quotes?search=Admin%20Target', { headers: { cookie: adminCookie } })
  assert.equal(byName.body.total, 1)
  const byCompany = await request('/api/admin/quotes?search=Target%20Builders', { headers: { cookie: adminCookie } })
  assert.equal(byCompany.body.total, 1)
  const noMatch = await request('/api/admin/quotes?search=NoSuchCustomerXYZ', { headers: { cookie: adminCookie } })
  assert.equal(noMatch.body.total, 0)

  // Status filter before and after update.
  const filterNew = await request('/api/admin/quotes?status=New&search=Admin%20Target', { headers: { cookie: adminCookie } })
  assert.equal(filterNew.body.total, 1)
  const filterReview = await request('/api/admin/quotes?status=Under%20Review&search=Admin%20Target', {
    headers: { cookie: adminCookie },
  })
  assert.equal(filterReview.body.total, 0)

  const detail = await request(`/api/admin/quotes/${item.id}`, { headers: { cookie: adminCookie } })
  assert.equal(detail.status, 200)
  const req = detail.body.request
  assert.equal(req.reference, ref)
  assert.equal(req.customer.fullName, 'Admin Target')
  assert.equal(req.customer.email, 'admin-target@example.com')
  assert.equal(req.details.location, 'Nairobi')
  assert.equal(req.services.length, 1)
  assert.equal(req.services[0].key, 'kitchens')
  assert.equal(req.services[0].lineItems.length, 5)
  assert.ok(req.services[0].specifications.some((row) => row.label === 'Layout' && row.value === 'Straight kitchen'))
  assert.equal(req.attachments.length, 1)
  assert.equal(req.attachments[0].originalName, 'floor-plan.pdf')
  assert.equal(req.attachments[0].kind, 'pdf')
  assert.equal(req.attachments[0].downloadUrl, `/api/admin/attachments/${req.attachments[0].id}`)
  assert.equal(req.history.length, 1)
  assert.equal(req.history[0].status, 'New')
  assert.equal(req.notifications.length, 2)
  assert.ok(req.notifications.every((n) => n.status === 'not_configured'))
  assert.equal(req.pricingSnapshot.version, '2026.1-provisional')
  assert.equal(req.estimate.total, 338000)

  // Attachment download requires admin session and returns the original bytes.
  const noAuthDownload = await fetch(`${base}${req.attachments[0].downloadUrl}`)
  assert.equal(noAuthDownload.status, 401)
  const download = await fetch(`${base}${req.attachments[0].downloadUrl}`, { headers: { cookie: adminCookie } })
  assert.equal(download.status, 200)
  assert.equal(download.headers.get('content-type'), 'application/pdf')
  assert.match(download.headers.get('content-disposition'), /floor-plan\.pdf/)
  const downloaded = Buffer.from(await download.arrayBuffer())
  assert.deepEqual(downloaded, PDF)

  // Status update with note appends history.
  const update = await request(`/api/admin/quotes/${item.id}/status`, {
    method: 'PATCH',
    headers: { cookie: adminCookie },
    body: { status: 'Under Review', note: 'Site visit to be arranged' },
  })
  assert.equal(update.status, 200)
  assert.equal(update.body.status, 'Under Review')

  const invalidStatus = await request(`/api/admin/quotes/${item.id}/status`, {
    method: 'PATCH',
    headers: { cookie: adminCookie },
    body: { status: 'Not A Status' },
  })
  assert.equal(invalidStatus.status, 422)

  const updated = await request(`/api/admin/quotes/${item.id}`, { headers: { cookie: adminCookie } })
  assert.equal(updated.body.request.status, 'Under Review')
  assert.equal(updated.body.request.history.length, 2)
  assert.equal(updated.body.request.history[1].status, 'Under Review')
  assert.equal(updated.body.request.history[1].note, 'Site visit to be arranged')
  assert.equal(updated.body.request.history[1].changed_by, ADMIN.email)

  const filterReviewAfter = await request('/api/admin/quotes?status=Under%20Review&search=Admin%20Target', {
    headers: { cookie: adminCookie },
  })
  assert.equal(filterReviewAfter.body.total, 1)
})

test('pricing versions: new version, validation, duplicate guard, historical snapshot preservation and activation', async () => {
  const submit = await request('/api/builder/quotes', {
    method: 'POST',
    body: validSubmission({ customer: { name: 'Snapshot User', email: 'snapshot@example.com', phone: '+254 700 000002', company: '' } }),
  })
  assert.equal(submit.status, 201)
  assert.equal(submit.body.reference.length > 0, true)
  const selfRef = submit.body.reference
  const requestRow = instance.db.prepare('SELECT * FROM quotation_requests WHERE reference = ?').get(selfRef)

  const pricing = await request('/api/admin/pricing', { headers: { cookie: adminCookie } })
  assert.equal(pricing.status, 200)
  assert.equal(pricing.body.active.version, '2026.1-provisional')
  assert.ok(pricing.body.versions.some((v) => v.version === '2026.1-provisional' && v.isActive))

  // Invalid configuration is rejected with details.
  const invalid = structuredClone(pricing.body.active)
  invalid.version = '2026.9-invalid'
  invalid.vat.rate = 4
  invalid.contingency.maxRate = 0.25
  const invalidRes = await request('/api/admin/pricing', {
    method: 'POST',
    headers: { cookie: adminCookie },
    body: { config: invalid, label: 'Bad' },
  })
  assert.equal(invalidRes.status, 422)
  assert.ok(Array.isArray(invalidRes.body.details) && invalidRes.body.details.length >= 2)

  // Create a new version with changed rates and VAT enabled.
  const next = structuredClone(pricing.body.active)
  next.version = '2026.2-test'
  next.services.kitchens.rates.baseCabinetPerLm = 40000
  next.vat.enabled = true
  const created = await request('/api/admin/pricing', {
    method: 'POST',
    headers: { cookie: adminCookie },
    body: { config: next, label: 'Supplier review uplift' },
  })
  assert.equal(created.status, 201)
  assert.equal(created.body.active.version, '2026.2-test')

  // Duplicate version identifier is rejected.
  const duplicate = await request('/api/admin/pricing', {
    method: 'POST',
    headers: { cookie: adminCookie },
    body: { config: next, label: 'Duplicate' },
  })
  assert.equal(duplicate.status, 409)

  // New estimates use the new active version: base 3×40,000 + 54,000 + 60,000 + 96,000 + 23,000 = 353,000, +16% VAT = 409,480.
  const estimateRes = await request('/api/builder/estimate', {
    method: 'POST',
    body: { services: ['kitchens'], configs: { kitchens: kitchenConfig() } },
  })
  assert.equal(estimateRes.status, 200)
  assert.equal(estimateRes.body.estimate.pricingVersion, '2026.2-test')
  assert.equal(estimateRes.body.estimate.baseCost, 353000)
  assert.equal(estimateRes.body.estimate.vat.enabled, true)
  assert.equal(estimateRes.body.estimate.total, 353000 + Math.round(353000 * 0.16))

  // Historical request keeps its original snapshot and estimate untouched.
  const oldDetail = await request(`/api/admin/quotes/${instance.db.prepare('SELECT id FROM quotation_requests WHERE reference = ?').get(selfRef).id}`, {
    headers: { cookie: adminCookie },
  })
  assert.equal(oldDetail.body.request.pricingVersion, '2026.1-provisional')
  assert.equal(oldDetail.body.request.pricingSnapshot.version, '2026.1-provisional')
  assert.equal(oldDetail.body.request.pricingSnapshot.vat.enabled, false)
  assert.equal(oldDetail.body.request.estimate.total, 338000)

  const rawRow = instance.db.prepare('SELECT * FROM quotation_requests WHERE id = ?').get(Number(requestRow.id))
  assert.equal(rawRow.pricing_version, '2026.1-provisional')
  assert.equal(JSON.parse(rawRow.estimate_json).total, 338000)
  assert.equal(JSON.parse(rawRow.pricing_snapshot_json).services.kitchens.rates.baseCabinetPerLm, 35000)

  // Re-activate the original version and confirm new estimates return to it.
  const versions = await request('/api/admin/pricing', { headers: { cookie: adminCookie } })
  const original = versions.body.versions.find((v) => v.version === '2026.1-provisional')
  const activate = await request(`/api/admin/pricing/${original.id}/activate`, {
    method: 'POST',
    headers: { cookie: adminCookie },
  })
  assert.equal(activate.status, 200)
  assert.equal(activate.body.active.version, '2026.1-provisional')

  const restoredEstimate = await request('/api/builder/estimate', {
    method: 'POST',
    body: { services: ['kitchens'], configs: { kitchens: kitchenConfig() } },
  })
  assert.equal(restoredEstimate.body.estimate.pricingVersion, '2026.1-provisional')
  assert.equal(restoredEstimate.body.estimate.total, 338000)
  assert.equal(restoredEstimate.body.estimate.vat.enabled, false)

  // Server recalculation for submit ignores tampered pricingVersion and uses active pricing.
  const resubmit = await request('/api/builder/quotes', {
    method: 'POST',
    body: validSubmission({
      pricingVersion: '2026.2-test',
      customer: { name: 'Tamper Test', email: 'tamper@example.com', phone: '+254 700 000003', company: '' },
    }),
  })
  assert.equal(resubmit.status, 201)
  assert.equal(resubmit.body.estimate.pricingVersion, '2026.1-provisional')
  assert.equal(resubmit.body.estimate.total, 338000)
})

test('cross-origin state-changing requests are rejected by the origin guard', async () => {
  const blocked = await request('/api/builder/quotes', {
    method: 'POST',
    headers: { origin: 'https://evil.example' },
    body: validSubmission(),
  })
  assert.equal(blocked.status, 403)
  assert.equal(blocked.body.error, 'Request origin is not allowed.')
})
