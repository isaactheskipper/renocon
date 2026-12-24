// Stage 2B tests for server-side pricing/quotation integrity and the shared
// email configuration/templates used by both the Node backend and the
// Supabase email-worker Edge Function. No live SMTP or Supabase calls.

import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_PRICING_CONFIG,
  clonePricingConfig,
  validatePricingConfig,
} from '../shared/pricing-config.js'
import { calculateEstimate, formatEstimateTotal, formatKes } from '../shared/pricing-engine.js'
import { createEmptyConfigs, SERVICE_KEYS } from '../shared/builder-schema.js'
import { sanitiseServiceConfig } from '../shared/builder-sanitize.js'
import { validateServiceConfig } from '../shared/builder-validation.js'
import { describeProjectType, describeService } from '../shared/builder-summary.js'
import { computeSubmissionFingerprint } from '../shared/quote-canonical.js'
import {
  buildCustomerEmail,
  buildInternalEmail,
  buildQuotationNotificationMessage,
  resolveMailConfig,
  sanitizeEmailError,
  validateEdgeSmtpPort,
} from '../supabase/functions/_shared/email-templates.js'
import { resolveMailConfig as nodeResolveMailConfig } from '../server/email.mjs'

const pricing = () => clonePricingConfig(DEFAULT_PRICING_CONFIG)

function rawConfigs() {
  const empty = createEmptyConfigs()
  return {
    kitchens: {
      ...empty.kitchens,
      layout: 'straight',
      measurementMode: 'advanced',
      advanced: {
        baseLength: '3',
        wallLength: '2',
        tallLength: '1',
        worktopArea: '4',
        drawerUnits: '2',
      },
      cabinetMaterial: 'melamine',
      worktopMaterial: 'granite',
      notes: 'Complete kitchen',
    },
    wardrobes: {
      ...empty.wardrobes,
      type: 'sliding',
      measurementMode: 'simple',
      simple: { width: '2.4', height: '2', depth: '0.6' },
      advanced: { sections: [{ width: '', height: '' }], depth: '' },
      material: 'melamine',
      mirrorDoors: true,
    },
    cnc: {
      ...empty.cnc,
      material: 'mdf',
      workRequired: ['cutting', 'engraving'],
      sheetQuantity: '5',
      thickness: '18 mm',
      engravingRequirement: 'Logo on panel',
    },
    furniture: {
      ...empty.furniture,
      category: 'tvUnit',
      quantity: '1',
      dimensions: { widthCm: '180', depthCm: '45', heightCm: '55' },
      materialPreference: 'melamine',
      colourFinish: 'Charcoal',
      designPreference: 'contemporary',
    },
    fitouts: {
      ...empty.fitouts,
      propertyType: 'office',
      areas: ['reception', 'workspaces'],
      floorAreaSqm: '100',
      rooms: '5',
      drawingsAvailable: 'yes',
      finishLevel: 'standard',
    },
  }
}

test('all five service calculators produce authoritative priced estimates after sanitization and validation', () => {
  const raw = rawConfigs()
  const cfg = pricing()
  assert.deepEqual(validatePricingConfig(cfg), [])

  const configs = {}
  for (const key of SERVICE_KEYS) {
    configs[key] = sanitiseServiceConfig(key, raw[key])
    assert.deepEqual(validateServiceConfig(key, configs[key]), {}, `${key} config should validate`)
    const estimate = calculateEstimate({ services: [key], configs: { [key]: configs[key] } }, cfg)
    assert.equal(estimate.services.length, 1)
    assert.ok(estimate.services[0].lineItems.length > 0, `${key} should price at least one line item`)
    assert.ok(estimate.baseCost > 0, `${key} should have a positive base cost`)
    assert.ok(describeService(key, configs[key]).length > 0, `${key} should have specification rows`)
  }

  const kitchen = calculateEstimate({ services: ['kitchens'], configs: { kitchens: configs.kitchens } }, cfg)
  assert.equal(kitchen.total, 338000)
  assert.equal(kitchen.manualAssessmentRequired, false)

  const wardrobe = calculateEstimate({ services: ['wardrobes'], configs: { wardrobes: configs.wardrobes } }, cfg)
  assert.equal(wardrobe.total, 182400)
  assert.equal(wardrobe.services[0].lineItems.filter((item) => /mirror/i.test(item.label)).length, 1)

  const cnc = calculateEstimate({ services: ['cnc'], configs: { cnc: configs.cnc } }, cfg)
  assert.equal(cnc.total, 20000)

  // Furniture is starting-price only and always carries a review note, but is
  // still a server-priced estimate when the category is known.
  const furniture = calculateEstimate({ services: ['furniture'], configs: { furniture: configs.furniture } }, cfg)
  assert.equal(furniture.total, 55000)
  assert.equal(furniture.manualReviewRequired, true)

  const fitout = calculateEstimate({ services: ['fitouts'], configs: { fitouts: configs.fitouts } }, cfg)
  assert.equal(fitout.total, 2000000)
  assert.equal(fitout.manualAssessmentRequired, false)
})

test('manual/incomplete rules never trust client totals and preserve ranges and single contingency', async () => {
  const state = rawConfigs()
  const slow = {
    ...state.kitchens,
    measurementMode: 'simple',
    simple: { cabinetLength: '4.5', worktopArea: '3.2' },
    advanced: {},
  }
  const rangeEstimate = calculateEstimate(
    {
      services: ['kitchens'],
      configs: { kitchens: slow },
      // Injected client values must be ignored.
      total: 1,
      totalHigh: 1,
      estimate: { total: 1 },
    },
    pricing(),
  )
  assert.equal(rangeEstimate.baseCost, 157500 + 76800)
  assert.equal(rangeEstimate.baseCostHigh, 270000 + 76800)
  assert.equal(rangeEstimate.hasRange, true)
  assert.equal(rangeEstimate.contingency.applied, true)
  assert.equal(rangeEstimate.contingency.amount, Math.round(234300 * 0.1))
  assert.equal(
    formatEstimateTotal(rangeEstimate),
    `${formatKes(rangeEstimate.total)} – ${formatKes(rangeEstimate.totalHigh)}`,
  )

  const missingFurniture = calculateEstimate(
    {
      services: ['furniture'],
      configs: {
        furniture: {
          ...state.furniture,
          quantity: '2',
          needsMeasure: true,
          dimensions: {},
        },
      },
    },
    pricing(),
  )
  assert.equal(missingFurniture.baseCost, 110000)
  assert.equal(missingFurniture.contingency.applied, true)
  assert.equal(missingFurniture.contingency.amount, 11000)
  assert.equal(missingFurniture.total, 121000)

  const residentialFitout = calculateEstimate(
    {
      services: ['fitouts'],
      configs: { fitouts: { ...state.fitouts, propertyType: 'residential', floorAreaSqm: '100' } },
    },
    pricing(),
  )
  assert.equal(residentialFitout.manualAssessmentRequired, true)
  assert.equal(residentialFitout.total, 0)
  assert.equal(residentialFitout.totalHigh, 0)
  assert.ok(residentialFitout.unquotedItems.some((item) => /Residential interior fit-out/i.test(item)))

  const incomplete = calculateEstimate(
    { services: ['kitchens'], configs: { kitchens: createEmptyConfigs().kitchens } },
    pricing(),
  )
  assert.equal(incomplete.manualAssessmentRequired, true)
  assert.equal(incomplete.total, 0)
  assert.ok(incomplete.manualReviewReasons.length > 0)

  // Sanitization strips unknown fields and validation rejects unsupported values.
  const sanitised = sanitiseServiceConfig('kitchens', {
    ...state.kitchens,
    layout: 'evil-layout',
    injected: 'should-not-survive',
  })
  assert.equal('injected' in sanitised, false)
  assert.equal(sanitised.layout, '')
  assert.ok(Object.keys(validateServiceConfig('kitchens', sanitised)).length > 0)

  const cloned = pricing()
  const fp1 = await computeSubmissionFingerprint({
    projectType: 'residential',
    services: ['kitchens'],
    configs: { kitchens: state.kitchens },
    details: { location: 'Nairobi', address: 'Westlands', budget: '', notes: '' },
    customer: { name: 'Jane', email: 'JANE@example.com', phone: '+254700000000', company: '' },
    attachments: [],
  })
  const fp2 = await computeSubmissionFingerprint({
    projectType: 'residential',
    services: ['kitchens'],
    configs: { kitchens: state.kitchens },
    details: { location: 'Nairobi', address: 'Westlands', budget: '', notes: '' },
    customer: { name: 'Jane', email: 'jane@example.com', phone: '+254700000000', company: '' },
    attachments: [],
  })
  assert.equal(fp1, fp2)
  assert.equal(cloned.version, DEFAULT_PRICING_CONFIG.version)
})

test('email configuration resolves truthfully and matches between Node and Edge shared helpers', () => {
  const unconfigured = resolveMailConfig({})
  assert.equal(unconfigured.configured, false)
  assert.ok(unconfigured.missing.includes('MAIL_FROM'))
  assert.ok(unconfigured.missing.includes('SMTP_HOST (or SMTP_URL)'))
  assert.equal(unconfigured.recipient, 'info@renocon.biz')

  const configured = resolveMailConfig({
    MAIL_FROM: 'Renocon <no-reply@renocon.biz>',
    SMTP_HOST: 'smtp.example.com',
    SMTP_PORT: '465',
    SMTP_USER: 'user',
    SMTP_PASS: 'secret',
    APP_PUBLIC_URL: 'https://example.com/',
  })
  assert.equal(configured.configured, true)
  assert.deepEqual(configured.missing, [])
  assert.equal(configured.secure, true)
  assert.equal(configured.publicUrl, 'https://example.com')
  assert.equal(nodeResolveMailConfig({ MAIL_FROM: 'x', SMTP_HOST: 'h' }).configured, true)

  const urlConfigured = resolveMailConfig({
    MAIL_FROM: 'x@example.com',
    SMTP_URL: 'smtps://user:pass@smtp.example.com:465',
  })
  assert.equal(urlConfigured.configured, true)
  assert.equal(urlConfigured.smtpUrl.startsWith('smtps://'), true)
})

test('Edge SMTP port validation accepts port 465 with implicit TLS', () => {
  assert.equal(validateEdgeSmtpPort(465), 465)
  assert.equal(validateEdgeSmtpPort('465'), 465)
})

test('Edge SMTP port validation rejects port 25', () => {
  assert.throws(() => validateEdgeSmtpPort(25), /not supported on Supabase Edge Functions/)
  assert.throws(() => validateEdgeSmtpPort('25'), /not supported on Supabase Edge Functions/)
})

test('Edge SMTP port validation rejects port 587', () => {
  assert.throws(() => validateEdgeSmtpPort(587), /not supported on Supabase Edge Functions/)
  assert.throws(() => validateEdgeSmtpPort('587'), /not supported on Supabase Edge Functions/)
})

test('Edge SMTP port validation accepts smtps:// URL on port 465', () => {
  const parsed = new URL('smtps://user:pass@smtp.example.com:465')
  const secure = parsed.protocol === 'smtps:'
  const port = Number(parsed.port) || (secure ? 465 : 587)
  assert.equal(port, 465)
  assert.equal(secure, true)
  assert.equal(validateEdgeSmtpPort(port), 465)
})

test('Edge SMTP port validation rejects smtp:// URL on port 587', () => {
  const parsed = new URL('smtp://user:pass@smtp.example.com:587')
  const secure = parsed.protocol === 'smtps:'
  const port = Number(parsed.port) || (secure ? 465 : 587)
  assert.equal(port, 587)
  assert.equal(secure, false)
  assert.throws(() => validateEdgeSmtpPort(port), /not supported on Supabase Edge Functions/)
})

test('Edge SMTP port validation rejects default smtp:// URL port (587)', () => {
  const parsed = new URL('smtp://smtp.example.com')
  const secure = parsed.protocol === 'smtps:'
  const port = Number(parsed.port) || (secure ? 465 : 587)
  assert.equal(port, 587)
  assert.throws(() => validateEdgeSmtpPort(port), /not supported on Supabase Edge Functions/)
})

test('Edge SMTP port validation accepts default smtps:// URL port (465)', () => {
  const parsed = new URL('smtps://smtp.example.com')
  const secure = parsed.protocol === 'smtps:'
  const port = Number(parsed.port) || (secure ? 465 : 587)
  assert.equal(port, 465)
  assert.equal(secure, true)
  assert.equal(validateEdgeSmtpPort(port), 465)
})

test('missing SMTP configuration still resolves as not configured', () => {
  const unconfigured = resolveMailConfig({})
  assert.equal(unconfigured.configured, false)
  assert.ok(unconfigured.missing.includes('MAIL_FROM'))
  assert.ok(unconfigured.missing.includes('SMTP_HOST (or SMTP_URL)'))
})

test('smtp error sanitizer does not reveal credentials or full URL', () => {
  const unsafe = new Error(
    'Failed to connect to smtps://user:secret@smtp.example.com:465: ECONNREFUSED',
  )
  const safe = sanitizeEmailError(unsafe)
  assert.ok(!safe.includes('secret'), 'password must be redacted')
  assert.ok(!safe.includes('user:'), 'credentials must be redacted')
  assert.ok(safe.includes('[REDACTED_CREDENTIALS]'), 'credentials must be replaced')
  assert.ok(!safe.includes('user:secret@'), 'full credentials must be redacted from URL')
})

test('smtp error sanitizer redacts JWT-like tokens', () => {
  const unsafe = new Error('Delivery failed with token eyJhbGciOiJIUzI1NiJ9.payload.signature')
  const safe = sanitizeEmailError(unsafe)
  assert.ok(!safe.includes('eyJhbGciOiJIUzI1NiJ9'), 'token must be redacted')
  assert.ok(safe.includes('[REDACTED_TOKEN]'), 'token must be replaced')
})

test('shared internal/customer templates escape HTML, disclose review status, and omit unsupported kinds', () => {
  const state = rawConfigs()
  const configs = {
    kitchens: sanitiseServiceConfig('kitchens', {
      ...state.kitchens,
      notes: '<script>alert("x")</script>',
    }),
  }
  const estimate = calculateEstimate({ services: ['kitchens'], configs }, pricing())
  const record = {
    id: '33333333-3333-4333-8333-333333333333',
    reference: 'REN-2026-00042',
    createdAt: '2026-12-24T08:00:00.000Z',
    projectType: 'residential',
    pricingVersion: pricing().version,
    details: {
      location: 'Nairobi <b>',
      address: 'Westlands & Co',
      budget: 'KES 200,000',
      notes: '<img src=x onerror=alert(1)>',
    },
    customer: {
      fullName: 'Jane <Test>',
      email: 'jane@example.com',
      phone: '+254 700 000000',
      company: 'A & B Ltd',
    },
    services: estimate.services.map((service) => ({
      key: service.key,
      label: service.label,
      specifications: describeService(service.key, configs[service.key]),
      lineItems: service.lineItems,
      unquotedItems: service.unquotedItems,
      incompleteReasons: service.incompleteReasons,
      reviewNotes: service.reviewNotes,
    })),
    estimate,
    attachments: [{ original_name: '<plan>.pdf', kind: 'pdf', size_bytes: 2048 }],
  }
  const mailConfig = resolveMailConfig({
    MAIL_FROM: 'Renocon <no-reply@renocon.biz>',
    SMTP_HOST: 'smtp.example.com',
    APP_PUBLIC_URL: 'https://example.com',
  })

  const internal = buildQuotationNotificationMessage(record, 'internal', mailConfig)
  assert.ok(internal)
  assert.equal(internal.recipient, 'info@renocon.biz')
  assert.equal(internal.replyTo, 'jane@example.com')
  assert.equal(internal.subject, '[Renocon Project Builder] REN-2026-00042 — Jane <Test> — Kitchens')
  assert.equal(internal.html.includes('<script>'), false)
  assert.equal(internal.html.includes('<img src=x'), false)
  assert.equal(internal.html.includes('&lt;script&gt;'), true)
  assert.equal(internal.html.includes('https://example.com/admin'), true)
  assert.equal(internal.text.includes('REN-2026-00042'), true)
  assert.equal(internal.text.includes('UNAPPROVED'), true)

  const customer = buildQuotationNotificationMessage(record, 'customer_ack', mailConfig)
  assert.ok(customer)
  assert.equal(customer.recipient, 'jane@example.com')
  assert.equal(customer.replyTo, undefined)
  assert.equal(customer.subject, 'Your Renocon quotation request REN-2026-00042 has been received')
  assert.equal(customer.html.includes('<script>'), false)
  assert.equal(customer.html.includes('UNAPPROVED'), true)
  assert.equal(customer.html.includes('not a confirmed quotation'), true)
  assert.equal(customer.text.includes('REN-2026-00042'), true)

  const overridden = buildQuotationNotificationMessage(record, 'internal', mailConfig, {
    subject: 'Stored subject',
  })
  assert.equal(overridden.subject, 'Stored subject')
  assert.equal(buildQuotationNotificationMessage(record, 'unknown', mailConfig), null)
  assert.equal(describeProjectType('commercial'), 'Commercial')
  assert.equal(buildInternalEmail(record, mailConfig).subject.includes('REN-2026-00042'), true)
  assert.equal(buildCustomerEmail(record, mailConfig).subject.includes('REN-2026-00042'), true)

  // Manual-assessment template still renders without a numeric total.
  const manualEstimate = calculateEstimate(
    { services: ['kitchens'], configs: { kitchens: createEmptyConfigs().kitchens } },
    pricing(),
  )
  const manualRecord = { ...record, estimate: manualEstimate }
  const manualCustomer = buildCustomerEmail(manualRecord, mailConfig)
  assert.equal(manualCustomer.html.includes('Manual assessment required'), true)
})

test('email error sanitizer redacts addresses, URL credentials, tokens and control characters', () => {
  const raw =
    'SMTP failed\r\nfor jane@example.com at smtps://user:secret@smtp.example.com:465 token eyJhbGciOiJIUzI1NiJ9.payload.signature'
  const safe = sanitizeEmailError(raw)
  assert.equal(safe.includes('\n'), false)
  assert.equal(safe.includes('\r'), false)
  assert.equal(safe.includes('jane@example.com'), false)
  assert.equal(safe.includes('user:secret'), false)
  assert.equal(safe.includes('smtps://[REDACTED_CREDENTIALS]@smtp.example.com'), true)
  assert.equal(safe.includes('[REDACTED_TOKEN]'), true)
  assert.equal(sanitizeEmailError(''), 'Notification delivery failed.')
  assert.ok(sanitizeEmailError('x'.repeat(2000)).length <= 500)
})
