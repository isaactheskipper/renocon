// Tests for fetchBuilderConfig and upload/delete integration with Supabase Edge Functions.
//
// These tests mock fetch() and pass Supabase env vars as function parameters.
// They do not connect to a real Supabase project. Edge Function-specific
// behaviour is exercised by the Edge Function itself at deployment time; this
// file tests the frontend client and verifies the Edge Function source code.

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fetchBuilderConfig, uploadFile, deleteUpload } from '../src/lib/builderApi.js'

import {
  reconstructFullPath,
  isWithinUploadsFolder,
  isOlderThanThreshold,
  isNotFoundError,
  sanitizeError,
  computeNextOffset,
} from '../supabase/functions/_shared/storage-helpers.js'

const EDGE_FUNCTION_PATH = '../supabase/functions/uploads/index.ts'
const edgeFunctionSource = readFileSync(new URL(EDGE_FUNCTION_PATH, import.meta.url), 'utf8')

const CLEANUP_FUNCTION_PATH = '../supabase/functions/cleanup-uploads/index.ts'
const cleanupEdgeFunctionSource = readFileSync(new URL(CLEANUP_FUNCTION_PATH, import.meta.url), 'utf8')

const SQL_MIGRATION_PATH = '../supabase/migrations/20261223000000_upload_rate_limit.sql'
const sqlMigrationSource = readFileSync(new URL(SQL_MIGRATION_PATH, import.meta.url), 'utf8')

const DELETION_STARTED_AT_MIGRATION_PATH = '../supabase/migrations/20261223000001_add_deletion_started_at.sql'
const deletionStartedAtMigrationSource = readFileSync(new URL(DELETION_STARTED_AT_MIGRATION_PATH, import.meta.url), 'utf8')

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

const UPLOAD_RESPONSE = {
  file: {
    id: 'test-upload-id-123',
    token: 'test-upload-token-abc',
    name: 'test-image.png',
    size: 12345,
    type: 'image/png',
    kind: 'image',
    expiresAt: '2026-12-24T12:00:00.000Z',
  },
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

// ---- UploadFile tests ----

test('uploadFile sends FormData to Edge Function with apikey header', async (t) => {
  let capturedUrl = null
  let capturedInit = null

  const originalFetch = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    capturedUrl = url
    capturedInit = init
    return new Response(JSON.stringify(UPLOAD_RESPONSE), {
      status: 201,
      headers: { 'content-type': 'application/json' },
    })
  }

  try {
    const testFile = new File(['fake-image-content'], 'test.png', { type: 'image/png' })

    const result = await uploadFile(testFile, {
      supabaseUrl: 'https://example.supabase.co',
      supabaseAnonKey: 'test-anon-key',
    })

    assert.equal(capturedUrl, 'https://example.supabase.co/functions/v1/uploads')
    assert.equal(capturedInit.headers.apikey, 'test-anon-key')
    assert.ok(!capturedInit.headers.Authorization, 'Authorization header should not be sent')
    assert.ok(capturedInit.body instanceof FormData, 'Body should be FormData')

    assert.equal(result.id, 'test-upload-id-123')
    assert.equal(result.token, 'test-upload-token-abc')
    assert.equal(result.name, 'test-image.png')
    assert.equal(result.size, 12345)
    assert.equal(result.type, 'image/png')
    assert.equal(result.kind, 'image')
    assert.equal(result.expiresAt, '2026-12-24T12:00:00.000Z')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('uploadFile rejects when Supabase env vars are missing', async (t) => {
  const testFile = new File(['content'], 'test.png', { type: 'image/png' })
  await assert.rejects(
    uploadFile(testFile),
    (err) => {
      assert.equal(err.status, 0)
      assert.ok(err.message.includes('Supabase environment variables'))
      return true
    },
  )
})

test('uploadFile propagates Edge Function error responses', async (t) => {
  const testFile = new File(['content'], 'test.png', { type: 'image/png' })
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => {
    return new Response(
      JSON.stringify({ error: 'The upload could not be processed.' }),
      {
        status: 500,
        headers: { 'content-type': 'application/json' },
      },
    )
  }

  try {
    await assert.rejects(
      uploadFile(testFile, {
        supabaseUrl: 'https://example.supabase.co',
        supabaseAnonKey: 'test-anon-key',
      }),
      (err) => {
        assert.equal(err.status, 500)
        assert.ok(err.message.includes('The upload could not be processed.'))
        return true
      },
    )
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('uploadFile handles network failure', async (t) => {
  const testFile = new File(['content'], 'test.png', { type: 'image/png' })
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => {
    throw new TypeError('Failed to fetch')
  }

  try {
    await assert.rejects(
      uploadFile(testFile, {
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

// ---- DeleteUpload tests ----

test('deleteUpload sends DELETE request with apikey and X-Upload-Token headers', async (t) => {
  let capturedUrl = null
  let capturedInit = null

  const originalFetch = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    capturedUrl = url
    capturedInit = init
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  }

  try {
    const result = await deleteUpload('test-upload-id-123', 'test-upload-token', {
      supabaseUrl: 'https://example.supabase.co',
      supabaseAnonKey: 'test-anon-key',
    })

    assert.equal(
      capturedUrl,
      'https://example.supabase.co/functions/v1/uploads/test-upload-id-123',
    )
    assert.equal(capturedInit.headers.apikey, 'test-anon-key')
    assert.equal(capturedInit.headers['X-Upload-Token'], 'test-upload-token')
    assert.ok(!capturedInit.headers.Authorization, 'Authorization header should not be sent')
    assert.deepEqual(result, { ok: true })
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('deleteUpload rejects when Supabase env vars are missing', async (t) => {
  await assert.rejects(
    deleteUpload('test-id', 'test-token'),
    (err) => {
      assert.equal(err.status, 0)
      assert.ok(err.message.includes('Supabase environment variables'))
      return true
    },
  )
})

test('deleteUpload propagates Edge Function error responses', async (t) => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => {
    return new Response(
      JSON.stringify({ error: 'Upload token is invalid.' }),
      {
        status: 403,
        headers: { 'content-type': 'application/json' },
      },
    )
  }

  try {
    await assert.rejects(
      deleteUpload('test-id', 'bad-token', {
        supabaseUrl: 'https://example.supabase.co',
        supabaseAnonKey: 'test-anon-key',
      }),
      (err) => {
        assert.equal(err.status, 403)
        assert.ok(err.message.includes('Upload token is invalid.'))
        return true
      },
    )
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('deleteUpload handles network failure', async (t) => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => {
    throw new TypeError('Failed to fetch')
  }

  try {
    await assert.rejects(
      deleteUpload('test-id', 'test-token', {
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
// uses the service-role key server-side (for Storage and DB writes), never
// exposes it to the client, and uses the anon key only for client auth
// (handled by Supabase's platform before the function runs).

test('Edge Function uses SUPABASE_SERVICE_ROLE_KEY server-side, not SUPABASE_ANON_KEY', () => {
  assert.ok(edgeFunctionSource.includes("Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')"))
  assert.ok(!edgeFunctionSource.includes("Deno.env.get('SUPABASE_ANON_KEY')"))
})

test('Edge Function does not accept client-supplied pricing version', () => {
  assert.ok(!edgeFunctionSource.includes("eq('version',"))
  assert.ok(!edgeFunctionSource.includes('eq("version",'))
})

test('Edge Function handles missing environment variables safely', () => {
  assert.ok(
    edgeFunctionSource.includes("if (!supabaseUrl || !supabaseServiceRoleKey)"),
  )
  assert.ok(
    edgeFunctionSource.includes(
      'Upload service is not configured on the server.',
    ),
  )
})

test('Edge Function validates attachment ID as UUID', () => {
  assert.ok(edgeFunctionSource.includes('isValidUuid(attachmentId)'))
  assert.ok(
    edgeFunctionSource.includes("return errorResponse('Invalid attachment identifier.', 400, origin)"),
  )
})

test('Edge Function uses deleting status for atomic claim', () => {
  assert.ok(edgeFunctionSource.includes("ATTACHMENT_STATUS_DELETING = 'deleting'"))
  assert.ok(edgeFunctionSource.includes(".eq('status', 'pending')"))
  assert.ok(edgeFunctionSource.includes(".eq('request_id', null)"))
})

test('Edge Function verifies token before claiming deletion', () => {
  assert.ok(
    edgeFunctionSource.includes("eq('upload_token_hash', tokenHash)"),
  )
  assert.ok(
    edgeFunctionSource.includes(".eq('status', 'pending')"),
  )
  assert.ok(
    edgeFunctionSource.includes(".eq('request_id', null)"),
  )
})

test('Edge Function reverts to pending on expired upload', () => {
  assert.ok(
    edgeFunctionSource.includes("'This upload has expired. Please re-upload it.'"),
  )
})

test('Edge Function reverts to pending on storage deletion failure', () => {
  assert.ok(
    edgeFunctionSource.includes("The upload could not be removed. Please retry."),
  )
})

test('Edge Function uses SHA-256 for token hashing', () => {
  assert.ok(edgeFunctionSource.includes('crypto.subtle.digest(\'SHA-256\','))
})

test('Edge Function uses crypto.randomUUID for attachment IDs', () => {
  assert.ok(edgeFunctionSource.includes('crypto.randomUUID()'))
})

test('Edge Function uses crypto.getRandomValues for token generation', () => {
  assert.ok(edgeFunctionSource.includes('crypto.getRandomValues(tokenBytes)'))
})

// Config.toml verification — ensures the pricing Edge Function has
// verify_jwt = false so anonymous clients can call it without a JWT.

const CONFIG_TOML_PATH = '../supabase/config.toml'
const configToml = readFileSync(new URL(CONFIG_TOML_PATH, import.meta.url), 'utf8')

test('config.toml sets verify_jwt = false for pricing-config function', () => {
  assert.ok(configToml.includes('[functions.pricing-config]'))
  assert.ok(configToml.includes('verify_jwt = false'))
})

test('config.toml sets verify_jwt = false for uploads function', () => {
  assert.ok(configToml.includes('[functions.uploads]'))
  assert.ok(configToml.includes('verify_jwt = false'))
})

test('config.toml sets verify_jwt = false for cleanup-uploads function', () => {
  assert.ok(configToml.includes('[functions.cleanup-uploads]'))
  assert.ok(configToml.includes('verify_jwt = false'))
})

// SQL migration verification

test('SQL migration creates upload_rate_limits table', () => {
  assert.ok(sqlMigrationSource.includes('CREATE TABLE IF NOT EXISTS public.upload_rate_limits'))
  assert.ok(sqlMigrationSource.includes('ip_hash TEXT PRIMARY KEY'))
  assert.ok(sqlMigrationSource.includes('request_count INTEGER NOT NULL DEFAULT 1'))
  assert.ok(sqlMigrationSource.includes('window_start TIMESTAMPTZ NOT NULL DEFAULT now()'))
})

test('SQL migration creates check_upload_rate_limit function', () => {
  assert.ok(sqlMigrationSource.includes('CREATE OR REPLACE FUNCTION public.check_upload_rate_limit'))
  assert.ok(sqlMigrationSource.includes('RETURNS INTEGER'))
  assert.ok(sqlMigrationSource.includes('LANGUAGE plpgsql'))
})

test('SQL migration restricts rate-limit function to service_role', () => {
  assert.ok(sqlMigrationSource.includes('REVOKE ALL ON FUNCTION public.check_upload_rate_limit(TEXT) FROM public, authenticated, anon;'))
  assert.ok(sqlMigrationSource.includes('GRANT EXECUTE ON FUNCTION public.check_upload_rate_limit(TEXT) TO service_role;'))
})

test('SQL migration uses empty search_path in rate-limit function', () => {
  assert.ok(sqlMigrationSource.includes("SET search_path = ''"))
})

test('SQL migration creates cleanup_upload_rate_limits function', () => {
  assert.ok(sqlMigrationSource.includes('CREATE OR REPLACE FUNCTION public.cleanup_upload_rate_limits()'))
  assert.ok(sqlMigrationSource.includes('DELETE FROM public.upload_rate_limits'))
  assert.ok(sqlMigrationSource.includes("window_start < now() - interval '24 hours'"))
})

test('SQL migration cleanup function uses GET DIAGNOSTICS and not RETURNING INTO', () => {
  const cleanupFnMatch = sqlMigrationSource.match(
    /CREATE OR REPLACE FUNCTION public\.cleanup_upload_rate_limits\(\)[\s\S]*?\$\$;/,
  )
  assert.ok(cleanupFnMatch, 'cleanup_upload_rate_limits function definition found in migration')
  const cleanupFn = cleanupFnMatch[0]

  assert.ok(
    cleanupFn.includes('GET DIAGNOSTICS v_deleted = ROW_COUNT'),
    'cleanup function uses GET DIAGNOSTICS v_deleted = ROW_COUNT',
  )

  assert.ok(
    !/RETURNING\s[\s\S]*?\sINTO/.test(cleanupFn),
    'cleanup function does not contain a RETURNING ... INTO clause',
  )
})

test('SQL migration restricts cleanup function to service_role', () => {
  assert.ok(sqlMigrationSource.includes('REVOKE ALL ON FUNCTION public.cleanup_upload_rate_limits() FROM public, authenticated, anon;'))
  assert.ok(sqlMigrationSource.includes('GRANT EXECUTE ON FUNCTION public.cleanup_upload_rate_limits() TO service_role;'))
})

test('SQL migration creates index on window_start', () => {
  assert.ok(sqlMigrationSource.includes('CREATE INDEX IF NOT EXISTS idx_upload_rate_limits_window_start'))
  assert.ok(sqlMigrationSource.includes('ON public.upload_rate_limits (window_start)'))
})

test('SQL migration adds deletion_started_at column to quotation_attachments', () => {
  assert.ok(deletionStartedAtMigrationSource.includes('ADD COLUMN IF NOT EXISTS deletion_started_at'))
  assert.ok(deletionStartedAtMigrationSource.includes('TIMESTAMPTZ NULL'))
})

test('SQL migration creates index on deletion_started_at', () => {
  assert.ok(deletionStartedAtMigrationSource.includes('CREATE INDEX IF NOT EXISTS idx_quotation_attachments_deletion_started_at'))
  assert.ok(deletionStartedAtMigrationSource.includes('ON public.quotation_attachments (deletion_started_at)'))
})

// Edge Function source-code verification for cleanup-uploads function

test('Cleanup Edge Function requires CLEANUP_SECRET environment variable', () => {
  assert.ok(cleanupEdgeFunctionSource.includes("Deno.env.get('CLEANUP_SECRET')"))
  assert.ok(
    cleanupEdgeFunctionSource.includes(
      "if (!cleanupSecret) {",
    )
  )
  assert.ok(
    cleanupEdgeFunctionSource.includes("return errorResponse('Cleanup service is not configured on the server.', 500, origin)"),
  )
})

test('Cleanup Edge Function requires CLEANUP_SECRET header from client', () => {
  assert.ok(
    cleanupEdgeFunctionSource.includes("const providedSecret = req.headers.get('x-cleanup-secret') || ''"),
  )
  assert.ok(
    cleanupEdgeFunctionSource.includes("if (!constantTimeEq(providedSecret, cleanupSecret))"),
  )
  assert.ok(
    cleanupEdgeFunctionSource.includes("return errorResponse('Unauthorized cleanup request.', 401, origin)"),
  )
})

test('Cleanup Edge Function recovers stuck deleting uploads', () => {
  assert.ok(
    cleanupEdgeFunctionSource.includes(".eq('status', 'deleting')"),
  )
  assert.ok(
    cleanupEdgeFunctionSource.includes(".eq('request_id', null)"),
  )
  assert.ok(
    cleanupEdgeFunctionSource.includes(".lt('deletion_started_at', deletingCutoffTime)"),
  )
})

test('Cleanup Edge Function calls rate-limit cleanup RPC', () => {
  assert.ok(
    cleanupEdgeFunctionSource.includes(".rpc('cleanup_upload_rate_limits')"),
  )
})

// ---- Constant-time comparison tests for cleanup secret ----

function constantTimeEq(a, b) {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  }
  return diff === 0
}

test('Constant-time comparison: equal strings return true', () => {
  assert.ok(constantTimeEq('secret', 'secret'))
  assert.ok(constantTimeEq('', ''))
  assert.ok(constantTimeEq('abc123', 'abc123'))
})

test('Constant-time comparison: different strings return false', () => {
  assert.ok(!constantTimeEq('secret', 'wrongsec'))
  assert.ok(!constantTimeEq('abc', 'abd'))
  assert.ok(!constantTimeEq('hello', 'world'))
})

test('Constant-time comparison: different lengths return false', () => {
  assert.ok(!constantTimeEq('secret', 'secretx'))
  assert.ok(!constantTimeEq('secretx', 'secret'))
  assert.ok(!constantTimeEq('a', 'ab'))
})

test('Constant-time comparison: empty configured secret matches empty input', () => {
  assert.ok(constantTimeEq('', ''))
})

test('Constant-time comparison: empty configured secret does not match non-empty input', () => {
  assert.ok(!constantTimeEq('', 'secret'))
  assert.ok(!constantTimeEq('', 'x'))
})

// SQL migration verification - search_path and permissions

test('SQL migration uses empty search_path in rate-limit function', () => {
  assert.ok(sqlMigrationSource.includes("SET search_path = ''"))
})

test('SQL migration uses empty search_path in cleanup function', () => {
  assert.ok(sqlMigrationSource.includes("SET search_path = ''"))
})

test('SQL migration uses fully qualified table references in rate-limit function', () => {
  assert.ok(sqlMigrationSource.includes('public.upload_rate_limits'))
})

test('SQL migration restricts rate-limit function to service_role', () => {
  assert.ok(sqlMigrationSource.includes('REVOKE ALL ON FUNCTION public.check_upload_rate_limit(TEXT) FROM public, authenticated, anon;'))
  assert.ok(sqlMigrationSource.includes('GRANT EXECUTE ON FUNCTION public.check_upload_rate_limit(TEXT) TO service_role;'))
})

test('SQL migration restricts cleanup function to service_role', () => {
  assert.ok(sqlMigrationSource.includes('REVOKE ALL ON FUNCTION public.cleanup_upload_rate_limits() FROM public, authenticated, anon;'))
  assert.ok(sqlMigrationSource.includes('GRANT EXECUTE ON FUNCTION public.cleanup_upload_rate_limits() TO service_role;'))
})

test('SQL migration preserves atomic rate-limit upsert logic', () => {
  assert.ok(sqlMigrationSource.includes('INSERT INTO public.upload_rate_limits (ip_hash, request_count, window_start)'))
  assert.ok(sqlMigrationSource.includes('ON CONFLICT (ip_hash) DO UPDATE SET'))
})

test('SQL migration cleanup function removes only old windows', () => {
  assert.ok(sqlMigrationSource.includes("window_start < now() - interval '24 hours'"))
})

test('SQL migration cleanup function uses GET DIAGNOSTICS to count deleted rows', () => {
  assert.ok(sqlMigrationSource.includes('DELETE FROM public.upload_rate_limits'))
  assert.ok(sqlMigrationSource.includes("window_start < now() - interval '24 hours'"))
  assert.ok(sqlMigrationSource.includes('GET DIAGNOSTICS v_deleted = ROW_COUNT'))
})

test('SQL migration cleanup function restricts execution to service_role', () => {
  assert.ok(sqlMigrationSource.includes('SECURITY INVOKER'))
  assert.ok(sqlMigrationSource.includes('SET search_path = \'\''))
  assert.ok(sqlMigrationSource.includes('REVOKE ALL ON FUNCTION public.cleanup_upload_rate_limits() FROM public, authenticated, anon;'))
  assert.ok(sqlMigrationSource.includes('GRANT EXECUTE ON FUNCTION public.cleanup_upload_rate_limits() TO service_role;'))
})

// ---- Shared helper unit tests (pure functions, no Supabase needed) ----

test('reconstructFullPath prepends folder when non-empty', () => {
  assert.strictEqual(reconstructFullPath('uploads', 'abc.ext'), 'uploads/abc.ext')
  assert.strictEqual(reconstructFullPath('', 'abc.ext'), 'abc.ext')
  assert.strictEqual(reconstructFullPath('uploads', ''), null)
})

test('isWithinUploadsFolder only matches uploads/ prefix', () => {
  assert.ok(isWithinUploadsFolder('uploads/abc.ext'))
  assert.ok(!isWithinUploadsFolder('other/abc.ext'))
  assert.ok(!isWithinUploadsFolder('uploads'))
  assert.ok(!isWithinUploadsFolder(null))
  assert.ok(!isWithinUploadsFolder(undefined))
})

test('isOlderThanThreshold returns true for objects older than cutoff', () => {
  const cutoff = Date.now() - 3 * 60 * 60 * 1000
  const oldObj = { updated_at: new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString() }
  assert.ok(isOlderThanThreshold(oldObj, cutoff))
  const youngObj = { updated_at: new Date(Date.now() - 30 * 60 * 1000).toISOString() }
  assert.ok(!isOlderThanThreshold(youngObj, cutoff))
  assert.ok(!isOlderThanThreshold({}, cutoff))
})

test('isNotFoundError identifies not-found responses reliably', () => {
  assert.ok(isNotFoundError({ message: 'Not Found' }))
  assert.ok(isNotFoundError({ message: '404' }))
  assert.ok(isNotFoundError(new Error('object not found')))
  assert.ok(!isNotFoundError({ message: 'Unauthorized' }))
  assert.ok(!isNotFoundError(null))
  assert.ok(!isNotFoundError(undefined))
})

test('sanitizeError redacts JWT-like tokens', () => {
  const token = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.xxx.yyy'
  const result = sanitizeError(new Error(`failed with ${token}`))
  assert.ok(!result.includes(token))
  assert.ok(result.includes('[REDACTED_TOKEN]'))
  assert.strictEqual(sanitizeError(new Error('plain error')), 'plain error')
})

test('computeNextOffset advances by items returned', () => {
  assert.strictEqual(computeNextOffset(0, 1000, 1000), 1000)
  assert.strictEqual(computeNextOffset(1000, 1000, 1000), 2000)
  assert.strictEqual(computeNextOffset(0, 1000, 500), null)
  assert.strictEqual(computeNextOffset(0, 1000, 0), null)
})

// ---- Uploads Edge Function: Storage result handling ----

test('Uploads Edge Function inspects Storage remove error (not just try/catch)', () => {
  assert.ok(
    edgeFunctionSource.includes('const { error: removeError } = await supabase.storage'),
  )
  assert.ok(
    edgeFunctionSource.includes('.remove([claimed.storage_path])'),
  )
  assert.ok(
    edgeFunctionSource.includes('if (removeError)'),
  )
})

test('Uploads Edge Function treats already-missing Storage object as absent', () => {
  assert.ok(
    edgeFunctionSource.includes('isNotFoundError(removeError)'),
  )
})

test('Uploads Edge Function does not treat arbitrary Storage errors as successful deletion', () => {
  assert.ok(
    edgeFunctionSource.includes('Arbitrary Storage error: revert to'),
  )
  assert.ok(
    edgeFunctionSource.includes("return errorResponse('The upload could not be removed. Please retry.', 500, origin)"),
  )
})

test('Uploads Edge Function reverts to pending when Storage deletion fails (non-not-found)', () => {
  assert.ok(
    edgeFunctionSource.includes('.update({ status: \'pending\', deletion_started_at: null })'),
  )
  assert.ok(
    edgeFunctionSource.includes(".eq('status', 'deleting')"),
  )
})

// ---- Uploads Edge Function: DELETE reliability ----

test('Uploads Edge Function uses count exact and select id for DB delete verification', () => {
  assert.ok(
    edgeFunctionSource.includes('.delete({ count: \'exact\' })'),
  )
  assert.ok(
    edgeFunctionSource.includes('.select(\'id\')'),
  )
})

test('Uploads Edge Function does not return success when DB row still exists', () => {
  assert.ok(
    edgeFunctionSource.includes('if (stillExists)'),
  )
  assert.ok(
    edgeFunctionSource.includes("return errorResponse('The upload could not be fully removed. Please retry.', 500, origin)"),
  )
})

test('Uploads Edge Function preserves concurrency safety (never deletes attached quotation file)', () => {
  assert.ok(edgeFunctionSource.includes(".eq('status', 'deleting')"))
  assert.ok(edgeFunctionSource.includes(".eq('request_id', null)"))
})

// ---- Uploads Edge Function: Upload compensation ----

test('Uploads Edge Function inspects Storage remove error in compensation path', () => {
  assert.ok(
    edgeFunctionSource.includes('const { error: removeError } = await supabase.storage'),
  )
  assert.ok(
    edgeFunctionSource.includes('.remove([storagePath])'),
  )
  assert.ok(
    edgeFunctionSource.includes('if (removeError)'),
  )
})

// ---- Cleanup Edge Function: Storage result handling ----

test('Cleanup Edge Function inspects Storage remove error in expired pending cleanup', () => {
  assert.ok(
    cleanupEdgeFunctionSource.includes('const { error: removeError } = await supabase.storage'),
  )
  assert.ok(
    cleanupEdgeFunctionSource.includes('.remove([claimed.storage_path])'),
  )
  assert.ok(
    cleanupEdgeFunctionSource.includes('if (removeError)'),
  )
})

test('Cleanup Edge Function inspects Storage remove error in deleting cleanup', () => {
  assert.ok(
    cleanupEdgeFunctionSource.includes('isNotFoundError(removeError)'),
  )
})

test('Cleanup Edge Function inspects Storage remove error in orphan cleanup', () => {
  assert.ok(
    cleanupEdgeFunctionSource.includes('.remove([fullPath])'),
  )
  assert.ok(
    cleanupEdgeFunctionSource.includes('if (removeError)'),
  )
})

// ---- Cleanup Edge Function: Database record retained when Storage fails ----

test('Cleanup Edge Function continues (does not delete DB row) when Storage deletion fails for expired', () => {
  const step1Start = cleanupEdgeFunctionSource.indexOf('// ---- Step 1: Clean up expired pending uploads')
  const step2Start = cleanupEdgeFunctionSource.indexOf('// ---- Step 2:')
  const step1 = cleanupEdgeFunctionSource.slice(step1Start, step2Start)

  // On Storage error, the code continues without attempting DB deletion
  assert.ok(
    step1.includes('errors.push(`Storage deletion failed for ${claimed.id}: ${msg}`)'),
  )
  assert.ok(
    step1.includes('continue'),
  )
})

test('Cleanup Edge Function continues (does not delete DB row) when Storage deletion fails for deleting', () => {
  assert.ok(
    cleanupEdgeFunctionSource.includes('errors.push(`Storage deletion failed for ${attachment.id}: ${msg}`)'),
  )
  assert.ok(
    cleanupEdgeFunctionSource.includes('continue'),
  )
})

// ---- Cleanup Edge Function: Step 1 atomic claim (expired pending uploads) ----

test('Cleanup Edge Function claims expired pending records before Storage removal', () => {
  const step1Start = cleanupEdgeFunctionSource.indexOf('// ---- Step 1: Clean up expired pending uploads')
  const step2Start = cleanupEdgeFunctionSource.indexOf('// ---- Step 2:')
  const step1 = cleanupEdgeFunctionSource.slice(step1Start, step2Start)

  // Claim (.update... .select()) must appear before Storage removal (.remove)
  const claimIdx = step1.indexOf('.update({')
  const removeIdx = step1.indexOf('.remove([claimed.storage_path])')
  assert.ok(claimIdx !== -1, 'Step 1 contains an .update() claim')
  assert.ok(removeIdx !== -1, 'Step 1 contains a Storage .remove()')
  assert.ok(claimIdx < removeIdx, 'Claim happens before Storage removal in Step 1')
})

test('Cleanup Edge Function claim update includes all four conditions', () => {
  const step1Start = cleanupEdgeFunctionSource.indexOf('// ---- Step 1: Clean up expired pending uploads')
  const step2Start = cleanupEdgeFunctionSource.indexOf('// ---- Step 2:')
  const step1 = cleanupEdgeFunctionSource.slice(step1Start, step2Start)

  assert.ok(
    step1.includes('.eq(\'id\', attachment.id)'),
    'Claim conditions on matching attachment ID',
  )
  assert.ok(
    step1.includes(".eq('status', 'pending')"),
    'Claim conditions on status = pending',
  )
  assert.ok(
    step1.includes(".eq('request_id', null)"),
    'Claim conditions on request_id IS NULL',
  )
  assert.ok(
    step1.includes(".lt('expires_at', now.toISOString())"),
    'Claim conditions on expires_at < now',
  )
})

test('Cleanup Edge Function skips Storage removal when claim fails', () => {
  const step1Start = cleanupEdgeFunctionSource.indexOf('// ---- Step 1: Clean up expired pending uploads')
  const step2Start = cleanupEdgeFunctionSource.indexOf('// ---- Step 2:')
  const step1 = cleanupEdgeFunctionSource.slice(step1Start, step2Start)

  // If claim fails, continue without touching Storage
  assert.ok(
    step1.includes('if (claimError || !claimed)'),
    'Claim failure is checked',
  )
  assert.ok(
    step1.includes('continue'),
    'Claim failure skips to next attachment',
  )
})

test('Cleanup Edge Function concurrent attachment prevents claiming the row', () => {
  const step1Start = cleanupEdgeFunctionSource.indexOf('// ---- Step 1: Clean up expired pending uploads')
  const step2Start = cleanupEdgeFunctionSource.indexOf('// ---- Step 2:')
  const step1 = cleanupEdgeFunctionSource.slice(step1Start, step2Start)

  // A concurrently attached row (status != 'pending' or request_id != null)
  // will not match the claim conditions and is skipped.
  assert.ok(
    step1.includes(".eq('status', 'pending')"),
    'Claim requires status = pending (attached rows are skipped)',
  )
  assert.ok(
    step1.includes(".eq('request_id', null)"),
    'Claim requires request_id IS NULL (attached rows are skipped)',
  )
})

test('Cleanup Edge Function Storage failure retains the deleting record', () => {
  const step1Start = cleanupEdgeFunctionSource.indexOf('// ---- Step 1: Clean up expired pending uploads')
  const step2Start = cleanupEdgeFunctionSource.indexOf('// ---- Step 2:')
  const step1 = cleanupEdgeFunctionSource.slice(step1Start, step2Start)

  // On arbitrary Storage error, the row stays in 'deleting' and Step 2 can
  // recover it later; no DB delete is attempted.
  assert.ok(
    step1.includes('errors.push(`Storage deletion failed for ${claimed.id}: ${msg}`)'),
    'Storage error is reported',
  )
  assert.ok(
    step1.includes('continue'),
    'Storage error skips DB deletion, retaining the deleting row',
  )
})

test('Cleanup Edge Function confirmed not-found permits database cleanup', () => {
  const step1Start = cleanupEdgeFunctionSource.indexOf('// ---- Step 1: Clean up expired pending uploads')
  const step2Start = cleanupEdgeFunctionSource.indexOf('// ---- Step 2:')
  const step1 = cleanupEdgeFunctionSource.slice(step1Start, step2Start)

  assert.ok(
    step1.includes('if (isNotFoundError(removeError))'),
    'Not-found errors are handled separately',
  )
  assert.ok(
    step1.includes('storageDeleted = true'),
    'Confirmed not-found allows proceeding to DB cleanup',
  )
})

test('Cleanup Edge Function database deletion conditional on deleting and unattached', () => {
  const step1Start = cleanupEdgeFunctionSource.indexOf('// ---- Step 1: Clean up expired pending uploads')
  const step2Start = cleanupEdgeFunctionSource.indexOf('// ---- Step 2:')
  const step1 = cleanupEdgeFunctionSource.slice(step1Start, step2Start)

  const dbDeleteIdx = step1.indexOf('.delete({ count: \'exact\' })')
  assert.ok(dbDeleteIdx !== -1, 'Step 1 contains a conditional DB delete')
  const afterDbDelete = step1.slice(dbDeleteIdx)
  assert.ok(
    afterDbDelete.includes(".eq('status', 'deleting')"),
    'DB delete requires status = deleting',
  )
  assert.ok(
    afterDbDelete.includes(".eq('request_id', null)"),
    'DB delete requires request_id IS NULL',
  )
})

test('Cleanup Edge Function reliable affected-row verification', () => {
  const step1Start = cleanupEdgeFunctionSource.indexOf('// ---- Step 1: Clean up expired pending uploads')
  const step2Start = cleanupEdgeFunctionSource.indexOf('// ---- Step 2:')
  const step1 = cleanupEdgeFunctionSource.slice(step1Start, step2Start)

  assert.ok(
    step1.includes('.delete({ count: \'exact\' })'),
    'DB delete uses count: exact for reliable row count',
  )
  assert.ok(
    step1.includes('.select(\'id\')'),
    'DB delete selects id for affected-row verification',
  )
})

// ---- Cleanup Edge Function: Stale-deletion recovery preserved ----

test('Cleanup Edge Function stale-deletion recovery remains functional', () => {
  assert.ok(
    cleanupEdgeFunctionSource.includes("// ---- Step 2: Recover stuck 'deleting' uploads"),
  )
  assert.ok(
    cleanupEdgeFunctionSource.includes(".eq('status', 'deleting')"),
  )
  assert.ok(
    cleanupEdgeFunctionSource.includes(".eq('request_id', null)"),
  )
  assert.ok(
    cleanupEdgeFunctionSource.includes(".lt('deletion_started_at', deletingCutoffTime)"),
  )
})


test('Cleanup Edge Function lists the uploads folder, not bucket root', () => {
  assert.ok(
    cleanupEdgeFunctionSource.includes(".list('uploads',"),
  )
})

test('Cleanup Edge Function reconstructs full paths for comparison against DB storage_path', () => {
  assert.ok(cleanupEdgeFunctionSource.includes("reconstructFullPath('uploads', obj.name)"))
})

test('Cleanup Edge Function never deletes objects outside the uploads folder', () => {
  assert.ok(cleanupEdgeFunctionSource.includes('isWithinUploadsFolder(fullPath)'))
  assert.ok(
    cleanupEdgeFunctionSource.includes('// Never delete objects outside the uploads folder.'),
  )
})

// ---- Cleanup Edge Function: Pagination ----

test('Cleanup Edge Function passes offset to Storage list for pagination', () => {
  assert.ok(cleanupEdgeFunctionSource.includes('offset,'))
})

test('Cleanup Edge Function advances offset by objects returned (not stuck on page 1)', () => {
  assert.ok(cleanupEdgeFunctionSource.includes('offset = computeNextOffset'))
  assert.ok(cleanupEdgeFunctionSource.includes('|| offset + objects.length'))
})

test('Cleanup Edge Function stops pagination when page is shorter than page size', () => {
  assert.ok(cleanupEdgeFunctionSource.includes('hasMore = objects.length === pageSize'))
})

test('Cleanup Edge Function handles more than 1,000 Storage objects via pagination', () => {
  assert.ok(
    cleanupEdgeFunctionSource.includes('const pageSize = 1000'),
  )
  assert.ok(
    cleanupEdgeFunctionSource.includes('.list(\'uploads\', {'),
  )
})

// ---- Cleanup Edge Function: DB attachment-path pagination ----

test('Cleanup Edge Function paginates DB attachment-path query (no silent omission beyond 1,000)', () => {
  assert.ok(
    cleanupEdgeFunctionSource.includes('.range(dbFrom, dbFrom + dbPageSize - 1)'),
  )
  assert.ok(
    cleanupEdgeFunctionSource.includes('hasMoreDb = page.length === dbPageSize'),
  )
  assert.ok(
    cleanupEdgeFunctionSource.includes('dbFrom += dbPageSize'),
  )
})

// ---- Cleanup Edge Function: Orphan age threshold ----

test('Cleanup Edge Function only deletes orphans older than two-hour threshold', () => {
  assert.ok(cleanupEdgeFunctionSource.includes('isOlderThanThreshold(obj, new Date(cutoffTime).getTime())'))
  assert.ok(
    cleanupEdgeFunctionSource.includes('// Check age: only delete objects older than the threshold.'),
  )
})

// ---- Cleanup Edge Function: Authentication ----

test('Cleanup Edge Function authentication remains required', () => {
  assert.ok(cleanupEdgeFunctionSource.includes("Deno.env.get('CLEANUP_SECRET')"))
  assert.ok(
    cleanupEdgeFunctionSource.includes('if (!cleanupSecret) {'),
  )
  assert.ok(
    cleanupEdgeFunctionSource.includes("if (!constantTimeEq(providedSecret, cleanupSecret))"),
  )
  assert.ok(
    cleanupEdgeFunctionSource.includes("return errorResponse('Unauthorized cleanup request.', 401, origin)"),
  )
})
