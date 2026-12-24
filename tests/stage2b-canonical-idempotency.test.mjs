// Stage 2B static & source-integrity tests for the quotation submission
// canonicalization, idempotency persistence, feature flag and frontend client.
// These tests do not call Supabase or any remote service.

import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildCanonicalSubmissionPayload,
  computeSubmissionFingerprint,
  isValidIdempotencyKey,
  isValidPayloadFingerprint,
  sha256Hex,
  stableStringify,
} from '../shared/quote-canonical.js'
import {
  ApiError,
  QUOTATION_ATTEMPT_STORAGE_KEY,
  clearQuotationSubmissionAttempt,
  fetchConfirmation,
  isSupabaseQuotesEnabled,
  prepareQuotationSubmissionAttempt,
  submitQuotation,
} from '../src/lib/builderApi.js'
import { createInitialBuilderState } from '../shared/builder-schema.js'

const ATT_A = '11111111-1111-4111-8111-111111111111'
const ATT_B = '22222222-2222-4222-8222-222222222222'
const KEY_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function samplePayload() {
  const state = createInitialBuilderState()
  return {
    projectType: 'residential',
    services: ['kitchens', 'furniture'],
    configs: {
      kitchens: {
        ...state.configs.kitchens,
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
        notes: '  Test kitchen  ',
      },
      furniture: {
        ...state.configs.furniture,
        category: 'tvUnit',
        quantity: '1',
        dimensions: { widthCm: '180', depthCm: '45', heightCm: '55' },
        materialPreference: 'melamine',
        colourFinish: 'Charcoal',
        designPreference: 'contemporary',
      },
    },
    details: {
      location: 'Nairobi',
      address: 'Westlands',
      budget: 'KES 200,000',
      notes: 'Test project',
    },
    customer: {
      name: 'Jane Test',
      email: 'Jane@Example.com',
      phone: '+254 700 000000',
      company: 'Test Co',
    },
    attachments: [{ id: ATT_A, token: 'raw-token-a' }],
  }
}

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial))
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
    has: (key) => map.has(key),
    keys: () => [...map.keys()],
  }
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

test('canonical payload and fingerprint are deterministic and exclude secrets/client totals', async () => {
  assert.equal(
    await sha256Hex('abc'),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  )
  assert.equal(
    stableStringify({ b: 1, a: { d: true, c: [2, { z: null, y: 'x' }] } }),
    '{"a":{"c":[2,{"y":"x","z":null}],"d":true},"b":1}',
  )

  const payload = samplePayload()
  const canonical = buildCanonicalSubmissionPayload(payload)
  assert.deepEqual(canonical.services, ['furniture', 'kitchens'])
  assert.deepEqual(canonical.attachments, [ATT_A])
  assert.equal(canonical.customer.email, 'jane@example.com')
  assert.equal(canonical.details.location, 'Nairobi')
  // Client totals, estimates and pricing versions are not part of canonical input.
  assert.equal('estimate' in canonical, false)
  assert.equal('total' in canonical, false)
  assert.equal('pricingVersion' in canonical, false)

  const fpA = await computeSubmissionFingerprint(payload)
  assert.match(fpA, /^[0-9a-f]{64}$/)
  assert.equal(isValidPayloadFingerprint(fpA), true)
  assert.equal(isValidPayloadFingerprint(fpA.toUpperCase()), false)
  assert.equal(isValidPayloadFingerprint('abc'), false)

  // Same semantic payload in a different order/whitespace/case, with a
  // different upload token and injected client totals, has the same fingerprint.
  const reordered = samplePayload()
  reordered.services = ['furniture', 'kitchens']
  reordered.customer.email = 'jane@example.com'
  reordered.details.location = '  Nairobi  '
  reordered.attachments = [{ id: ATT_A, token: 'different-token' }]
  reordered.estimate = { total: 1 }
  reordered.total = 1
  reordered.pricingVersion = 'forged-version'
  assert.equal(await computeSubmissionFingerprint(reordered), fpA)

  const differentLocation = samplePayload()
  differentLocation.details.location = 'Mombasa'
  assert.notEqual(await computeSubmissionFingerprint(differentLocation), fpA)

  const differentConfig = samplePayload()
  differentConfig.configs.kitchens.advanced.drawerUnits = '4'
  assert.notEqual(await computeSubmissionFingerprint(differentConfig), fpA)

  const differentAttachment = samplePayload()
  differentAttachment.attachments = [{ id: ATT_B, token: 'raw-token-a' }]
  assert.notEqual(await computeSubmissionFingerprint(differentAttachment), fpA)
})

test('idempotency UUID validation and feature flag default/exact opt-in', () => {
  assert.equal(isValidIdempotencyKey('CF1A6A0A-7D2E-4D7A-9E79-4B1F2F0E3A11'), true)
  assert.equal(isValidIdempotencyKey('not-a-uuid'), false)
  assert.equal(isValidIdempotencyKey(null), false)

  // Disabled unless the build-time value is exactly the string 'true'.
  assert.equal(isSupabaseQuotesEnabled({}), false)
  assert.equal(isSupabaseQuotesEnabled({ VITE_SUPABASE_QUOTES_ENABLED: 'false' }), false)
  assert.equal(isSupabaseQuotesEnabled({ VITE_SUPABASE_QUOTES_ENABLED: 'TRUE' }), false)
  assert.equal(isSupabaseQuotesEnabled({ VITE_SUPABASE_QUOTES_ENABLED: ' true ' }), false)
  assert.equal(isSupabaseQuotesEnabled({ VITE_SUPABASE_QUOTES_ENABLED: '1' }), false)
  assert.equal(isSupabaseQuotesEnabled({ VITE_SUPABASE_QUOTES_ENABLED: 'true' }), true)
})

test('attempt idempotency key persists for unchanged retries, rotates on payload change, clears on success', async () => {
  const storage = memoryStorage()
  const payload = samplePayload()

  const first = await prepareQuotationSubmissionAttempt(payload, { storage })
  assert.equal(first.reused, false)
  assert.match(first.idempotencyKey, KEY_RE)

  const second = await prepareQuotationSubmissionAttempt(
    {
      ...payload,
      attachments: [{ id: ATT_A, token: 'new-token-after-network-retry' }],
      estimate: { total: 999 },
    },
    { storage },
  )
  assert.equal(second.reused, true)
  assert.equal(second.idempotencyKey, first.idempotencyKey)
  assert.equal(second.fingerprint, first.fingerprint)

  const changed = { ...payload, details: { ...payload.details, location: 'Mombasa' } }
  const third = await prepareQuotationSubmissionAttempt(changed, { storage })
  assert.equal(third.reused, false)
  assert.notEqual(third.idempotencyKey, first.idempotencyKey)
  assert.match(third.idempotencyKey, KEY_RE)

  clearQuotationSubmissionAttempt(storage)
  assert.equal(storage.has(QUOTATION_ATTEMPT_STORAGE_KEY), false)
})

test('malformed stored attempts are ignored safely and storage failures do not block preparation', async () => {
  const invalidKey = memoryStorage({
    [QUOTATION_ATTEMPT_STORAGE_KEY]: JSON.stringify({
      idempotencyKey: 'bad-key',
      fingerprint: await computeSubmissionFingerprint(samplePayload()),
    }),
  })
  const fromInvalidKey = await prepareQuotationSubmissionAttempt(samplePayload(), {
    storage: invalidKey,
  })
  assert.equal(fromInvalidKey.reused, false)
  assert.match(fromInvalidKey.idempotencyKey, KEY_RE)

  const invalidFingerprint = memoryStorage({
    [QUOTATION_ATTEMPT_STORAGE_KEY]: JSON.stringify({
      idempotencyKey: '33333333-3333-4333-8333-333333333333',
      fingerprint: 'not-a-fingerprint',
    }),
  })
  const fromInvalidFingerprint = await prepareQuotationSubmissionAttempt(samplePayload(), {
    storage: invalidFingerprint,
  })
  assert.equal(fromInvalidFingerprint.reused, false)
  assert.notEqual(fromInvalidFingerprint.idempotencyKey, '33333333-3333-4333-8333-333333333333')

  const throwingStorage = {
    getItem() {
      throw new Error('denied')
    },
    setItem() {
      throw new Error('denied')
    },
    removeItem() {
      throw new Error('denied')
    },
  }
  const prepared = await prepareQuotationSubmissionAttempt(samplePayload(), {
    storage: throwingStorage,
  })
  assert.match(prepared.idempotencyKey, KEY_RE)
  assert.doesNotThrow(() => clearQuotationSubmissionAttempt(throwingStorage))
})

test('feature flag disabled keeps the existing Node API route as default', async () => {
  const originalFetch = globalThis.fetch
  const calls = []
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init })
    return jsonResponse({ reference: 'REN-2026-00001' }, 201)
  }
  try {
    const result = await submitQuotation(samplePayload())
    assert.equal(result.reference, 'REN-2026-00001')
    assert.equal(calls.length, 1)
    assert.equal(calls[0].url, '/api/builder/quotes')
    assert.equal(calls[0].init.headers['Idempotency-Key'], undefined)
    assert.equal(calls[0].init.credentials, 'same-origin')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('enabled submission sends UUID idempotency header, keeps key after retryable failures, clears on success', async () => {
  const storage = memoryStorage()
  const payload = samplePayload()
  const expectedFingerprint = await computeSubmissionFingerprint(payload)
  let firstKey = null

  await assert.rejects(
    submitQuotation(payload, {
      enabled: true,
      storage,
      supabaseUrl: 'https://proj.supabase.co',
      supabaseAnonKey: 'anon-key',
      fetchImpl: async (url, init) => {
        assert.equal(url, 'https://proj.supabase.co/functions/v1/quotes')
        assert.equal(init.method, 'POST')
        assert.equal(init.headers.apikey, 'anon-key')
        assert.equal(init.headers.Authorization, undefined)
        assert.equal(init.headers['Content-Type'], 'application/json')
        firstKey = init.headers['Idempotency-Key']
        assert.match(firstKey, KEY_RE)
        throw new TypeError('network down')
      },
    }),
    (err) => err instanceof ApiError && err.status === 0,
  )
  assert.ok(firstKey)
  const savedAfterFailure = JSON.parse(storage.getItem(QUOTATION_ATTEMPT_STORAGE_KEY))
  assert.equal(savedAfterFailure.idempotencyKey, firstKey)
  assert.equal(savedAfterFailure.fingerprint, expectedFingerprint)

  let retryKey = null
  const result = await submitQuotation(
    { ...payload, total: 1, pricingVersion: 'forged' },
    {
      enabled: true,
      storage,
      supabaseUrl: 'https://proj.supabase.co',
      supabaseAnonKey: 'anon-key',
      fetchImpl: async (url, init) => {
        retryKey = init.headers['Idempotency-Key']
        return jsonResponse({ reference: 'REN-2026-00001', createdAt: '2026-12-24T00:00:00.000Z' }, 201)
      },
    },
  )
  assert.equal(result.reference, 'REN-2026-00001')
  assert.equal(retryKey, firstKey)
  assert.equal(storage.has(QUOTATION_ATTEMPT_STORAGE_KEY), false)
})

test('409 mismatch rotates key with the same fingerprint; 429 and 422 retain the attempt key', async () => {
  const storage = memoryStorage()
  const payload = samplePayload()
  const fingerprint = await computeSubmissionFingerprint(payload)
  const keys = []
  let call = 0

  const fetchImpl = async (url, init) => {
    keys.push(init.headers['Idempotency-Key'])
    call += 1
    if (call === 1) {
      return jsonResponse(
        { error: 'This quotation request conflicts with a previous submission.', code: 'IDEMPOTENCY_KEY_PAYLOAD_MISMATCH' },
        409,
      )
    }
    if (call === 2) {
      return jsonResponse({ error: 'Too many quotation requests.' }, 429)
    }
    if (call === 3) {
      return jsonResponse(
        { error: 'Please review the highlighted information.', fieldErrors: { 'details.location': 'Required' } },
        422,
      )
    }
    return jsonResponse({ reference: 'REN-2026-00002' }, 201)
  }

  await assert.rejects(
    submitQuotation(payload, {
      enabled: true,
      storage,
      supabaseUrl: 'https://proj.supabase.co',
      supabaseAnonKey: 'anon-key',
      fetchImpl,
    }),
    (err) => {
      assert.equal(err.status, 409)
      assert.equal(err.code, 'IDEMPOTENCY_KEY_PAYLOAD_MISMATCH')
      return true
    },
  )
  const rotated = JSON.parse(storage.getItem(QUOTATION_ATTEMPT_STORAGE_KEY))
  assert.notEqual(rotated.idempotencyKey, keys[0])
  assert.equal(rotated.fingerprint, fingerprint)
  assert.match(rotated.idempotencyKey, KEY_RE)

  // 429 retains the rotated key.
  await assert.rejects(
    submitQuotation(payload, {
      enabled: true,
      storage,
      supabaseUrl: 'https://proj.supabase.co',
      supabaseAnonKey: 'anon-key',
      fetchImpl,
    }),
    (err) => err.status === 429,
  )
  assert.equal(keys[1], rotated.idempotencyKey)
  assert.equal(JSON.parse(storage.getItem(QUOTATION_ATTEMPT_STORAGE_KEY)).idempotencyKey, rotated.idempotencyKey)

  // 422 validation errors retain the key so a corrected verification retry
  // does not create a new key unless the canonical payload changes.
  await assert.rejects(
    submitQuotation(payload, {
      enabled: true,
      storage,
      supabaseUrl: 'https://proj.supabase.co',
      supabaseAnonKey: 'anon-key',
      fetchImpl,
    }),
    (err) => {
      assert.equal(err.status, 422)
      assert.equal(err.fieldErrors['details.location'], 'Required')
      return true
    },
  )
  assert.equal(keys[2], rotated.idempotencyKey)
  assert.equal(JSON.parse(storage.getItem(QUOTATION_ATTEMPT_STORAGE_KEY)).idempotencyKey, rotated.idempotencyKey)

  const success = await submitQuotation(payload, {
    enabled: true,
    storage,
    supabaseUrl: 'https://proj.supabase.co',
    supabaseAnonKey: 'anon-key',
    fetchImpl,
  })
  assert.equal(success.reference, 'REN-2026-00002')
  assert.equal(keys[3], rotated.idempotencyKey)
  assert.equal(storage.has(QUOTATION_ATTEMPT_STORAGE_KEY), false)
})

test('confirmation lookup uses the Node route by default and Supabase only when enabled', async () => {
  const originalFetch = globalThis.fetch
  const calls = []
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init })
    return jsonResponse({ reference: 'REN-2026-00001' })
  }
  try {
    const viaNode = await fetchConfirmation('REN-2026-00001')
    assert.equal(viaNode.reference, 'REN-2026-00001')
    assert.equal(calls[0].url, '/api/builder/quotes/REN-2026-00001')
  } finally {
    globalThis.fetch = originalFetch
  }

  let captured = null
  const viaSupabase = await fetchConfirmation('REN-2026-00001', {
    enabled: true,
    supabaseUrl: 'https://proj.supabase.co',
    supabaseAnonKey: 'anon-key',
    fetchImpl: async (url, init) => {
      captured = { url, init }
      return jsonResponse({
        reference: 'REN-2026-00001',
        createdAt: '2026-12-24T00:00:00.000Z',
        projectType: 'residential',
        projectTypeLabel: 'Residential',
        services: [{ key: 'kitchens', label: 'Kitchens' }],
        location: 'Nairobi',
        estimate: {
          currency: 'KES',
          total: 338000,
          totalHigh: 338000,
          hasRange: false,
          manualAssessmentRequired: false,
        },
      })
    },
  })
  assert.equal(captured.url, 'https://proj.supabase.co/functions/v1/quotes/REN-2026-00001')
  assert.equal(captured.init.method, 'GET')
  assert.equal(captured.init.headers.apikey, 'anon-key')
  assert.equal(captured.init.headers.Authorization, undefined)
  assert.equal(viaSupabase.customerName, undefined)
  assert.equal(viaSupabase.customerEmail, undefined)
})

test('enabled submission rejects missing Supabase environment configuration clearly', async () => {
  await assert.rejects(
    submitQuotation(samplePayload(), {
      enabled: true,
      supabaseUrl: '',
      supabaseAnonKey: '',
    }),
    (err) => err instanceof ApiError && err.status === 0 && /not configured/.test(err.message),
  )
})
