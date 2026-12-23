// Tests for fetchBuilderConfig — Supabase Edge Function integration.
//
// These tests mock fetch() and pass Supabase env vars as function parameters.
// They do not connect to a real Supabase project. Edge Function-specific
// behaviour (inactive versions, multiple active configs, invalid config shape)
// is exercised by the Edge Function itself at deployment time; this file tests
// the frontend client.

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fetchBuilderConfig } from '../src/lib/builderApi.js'

const EDGE_FUNCTION_PATH = '../supabase/functions/pricing-config/index.ts'
const edgeFunctionSource = readFileSync(new URL(EDGE_FUNCTION_PATH, import.meta.url), 'utf8')

const VALID_CONFIG = {
  version: '2026.1-provisional',
  status: 'UNAPPROVED',
  currency: 'KES',
  provisional: true,
  notes: [],
  contingency: {
    maxRate: 0.1,
    appliesWhenIncomplete: true,
    explanation: 'Indicative allowance for incomplete specifications.',
  },
  vat: {
    enabled: false,
    rate: 0.16,
    label: 'VAT',
    note: 'Provisional 16% assumption, disabled.',
  },
  services: {
    kitchens: {
      enabled: true,
      rates: {
        baseCabinetPerLm: 35000,
        wallCabinetPerLm: 27000,
        tallCabinetPerLm: 60000,
        graniteWorktopPerSqm: 24000,
        quartzWorktopPerSqm: 33000,
        drawerUnit: 11500,
      },
    },
    wardrobes: {
      enabled: true,
      rates: {
        materialPerSqm: {
          melamine: 29000,
          paintedMdf: 32000,
          texturedPvc: 37000,
          veneer: 39000,
        },
        mirrorDoorPerSqm: 9000,
      },
    },
    cnc: {
      enabled: true,
      rates: {
        cuttingPerSheet: { mdf: 3500, acp: 1800, pvcFoam: 1800 },
        engravingSetup: 2500,
      },
    },
    furniture: {
      enabled: true,
      startingPrices: {
        officeDesk: 35000,
        tvUnit: 55000,
        diningTable6: 65000,
        customBedFrame: 55000,
        sofaSet: 90000,
        storageUnit: 35000,
      },
    },
    fitouts: {
      enabled: true,
      commercialRatesPerSqm: { essential: 12000, standard: 20000, premium: 32000 },
      residentialRatesPerSqm: null,
    },
  },
}

const VALID_RESPONSE = {
  pricing: VALID_CONFIG,
  pricingVersion: '2026.1-provisional',
  pricingStatus: 'UNAPPROVED',
  limits: { maxFiles: 8, maxFileSizeMb: 10 },
  acceptedTypes: [
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/pdf',
  ],
  emailConfigured: false,
}

test('fetchBuilderConfig returns pricing, limits, acceptedTypes and emailConfigured', async (t) => {
  let capturedUrl = null
  let capturedInit = null

  const originalFetch = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    capturedUrl = url
    capturedInit = init
    return new Response(JSON.stringify(VALID_RESPONSE), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  }

  try {
    const result = await fetchBuilderConfig({
      supabaseUrl: 'https://example.supabase.co',
      supabaseAnonKey: 'test-anon-key',
    })

    assert.equal(capturedUrl, 'https://example.supabase.co/functions/v1/pricing-config')
    assert.equal(result.pricingVersion, '2026.1-provisional')
    assert.equal(result.pricingStatus, 'UNAPPROVED')
    assert.equal(result.pricing.version, '2026.1-provisional')
    assert.equal(result.pricing.status, 'UNAPPROVED')
    assert.equal(result.pricing.currency, 'KES')
    assert.deepEqual(result.limits, { maxFiles: 8, maxFileSizeMb: 10 })
    assert.deepEqual(result.acceptedTypes, [
      'image/jpeg',
      'image/png',
      'image/webp',
      'application/pdf',
    ])
    assert.equal(result.emailConfigured, false)
    assert.equal(capturedInit.headers.apikey, 'test-anon-key')
    assert.ok(!capturedInit.headers.Authorization, 'Authorization header should not be sent')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('fetchBuilderConfig rejects when Supabase env vars are missing', async (t) => {
  await assert.rejects(
    fetchBuilderConfig(),
    (err) => {
      assert.equal(err.status, 0)
      assert.ok(err.message.includes('Supabase environment variables'))
      return true
    },
  )
})

test('fetchBuilderConfig rejects when only URL is provided', async (t) => {
  await assert.rejects(
    fetchBuilderConfig({ supabaseUrl: 'https://example.supabase.co' }),
    (err) => {
      assert.equal(err.status, 0)
      return true
    },
  )
})

test('fetchBuilderConfig rejects when only anon key is provided', async (t) => {
  await assert.rejects(
    fetchBuilderConfig({ supabaseAnonKey: 'test-anon-key' }),
    (err) => {
      assert.equal(err.status, 0)
      return true
    },
  )
})

test('fetchBuilderConfig propagates Edge Function error responses', async (t) => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => {
    return new Response(
      JSON.stringify({ error: 'No active pricing configuration found.' }),
      {
        status: 404,
        headers: { 'content-type': 'application/json' },
      },
    )
  }

  try {
    await assert.rejects(
      fetchBuilderConfig({
        supabaseUrl: 'https://example.supabase.co',
        supabaseAnonKey: 'test-anon-key',
      }),
      (err) => {
        assert.equal(err.status, 404)
        assert.ok(err.message.includes('No active pricing configuration'))
        return true
      },
    )
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('fetchBuilderConfig handles non-JSON error responses', async (t) => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => {
    return new Response('Internal Server Error', {
      status: 500,
      headers: { 'content-type': 'text/plain' },
    })
  }

  try {
    await assert.rejects(
      fetchBuilderConfig({
        supabaseUrl: 'https://example.supabase.co',
        supabaseAnonKey: 'test-anon-key',
      }),
      (err) => {
        assert.equal(err.status, 500)
        return true
      },
    )
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('fetchBuilderConfig handles network failure', async (t) => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => {
    throw new TypeError('Failed to fetch')
  }

  try {
    await assert.rejects(
      fetchBuilderConfig({
        supabaseUrl: 'https://example.supabase.co',
        supabaseAnonKey: 'test-anon-key',
      }),
      (err) => {
        assert.equal(err.status, 0)
        assert.ok(err.message.includes('could not reach the Renocon server'))
        return true
      },
    )
  } finally {
    globalThis.fetch = originalFetch
  }
})

// Edge Function source-code verification — ensures the deployed function
// uses the anonymous key and respects RLS (is_active = true), without
// requiring a live Supabase project or Deno runtime.

test('Edge Function uses SUPABASE_ANON_KEY, not SUPABASE_SERVICE_ROLE_KEY', () => {
  assert.ok(edgeFunctionSource.includes("Deno.env.get('SUPABASE_ANON_KEY')"))
  assert.ok(!edgeFunctionSource.includes("SUPABASE_SERVICE_ROLE_KEY"))
})

test('Edge Function filters by is_active = true (inactive versions excluded)', () => {
  assert.ok(edgeFunctionSource.includes(".eq('is_active', true)"))
})

test('Edge Function does not accept client-supplied pricing version', () => {
  assert.ok(!edgeFunctionSource.includes('eq(\'version\','))
  assert.ok(!edgeFunctionSource.includes('eq("version",'))
})

test('Edge Function handles missing environment variables safely', () => {
  assert.ok(
    edgeFunctionSource.includes("if (!supabaseUrl || !supabaseAnonKey)"),
  )
  assert.ok(
    edgeFunctionSource.includes(
      'Pricing service is not configured on the server.',
    ),
  )
})

// Config.toml verification — ensures the pricing Edge Function has
// verify_jwt = false so anonymous clients can call it without a JWT.

const CONFIG_TOML_PATH = '../supabase/config.toml'
const configToml = readFileSync(new URL(CONFIG_TOML_PATH, import.meta.url), 'utf8')

test('config.toml sets verify_jwt = false for pricing-config function', () => {
  assert.ok(configToml.includes('[functions.pricing-config]'))
  assert.ok(configToml.includes('verify_jwt = false'))
})
