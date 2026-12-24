// Stage 2B static security/contract assertions for the SQL migration, Edge
// Functions, shared domain copies, config and deployment defaults.
//
// These are intentionally static tests. Live Supabase deployment, SMTP
// delivery, scheduler execution and remote RLS/grants are NOT exercised here.

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (relativePath) => readFileSync(new URL(relativePath, import.meta.url), 'utf8')

const migration = read('../supabase/migrations/20261224000000_quotation_submission_email_outbox.sql')
const migrationFlat = migration.replace(/\s+/g, ' ')
const quotesSource = read('../supabase/functions/quotes/index.ts')
const workerSource = read('../supabase/functions/email-worker/index.ts')
const emailTemplatesSource = read('../supabase/functions/_shared/email-templates.js')
const configToml = read('../supabase/config.toml')
const envExample = read('../.env.example')
const pagesWorkflow = read('../.github/workflows/deploy-pages.yml')
const serverEmailSource = read('../server/email.mjs')

function functionDefinition(name) {
  const start = migration.search(new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\(`))
  assert.ok(start >= 0, `${name} must be defined in the migration`)
  const asIndex = migration.indexOf('AS $$', start)
  assert.ok(asIndex > start, `${name} must have AS $$`)
  const end = migration.indexOf('$$;', asIndex)
  assert.ok(end > asIndex, `${name} must close $$;`)
  return {
    header: migration.slice(start, asIndex),
    body: migration.slice(start, end + 3),
    flat: migration.slice(start, end + 3).replace(/\s+/g, ' '),
  }
}

const RPC_NAMES = [
  'check_api_rate_limit',
  'submit_quotation_request',
  'get_public_quotation_confirmation',
  'claim_email_notifications',
  'renew_email_notification_lease',
  'complete_email_notification',
  'fail_email_notification',
  'recover_expired_email_leases',
]

test('shared domain modules are byte-identical between Node and Edge copies', () => {
  const files = [
    'builder-sanitize.js',
    'builder-schema.js',
    'builder-summary.js',
    'builder-validation.js',
    'pricing-config.js',
    'pricing-engine.js',
    'quote-canonical.js',
  ]
  for (const file of files) {
    assert.equal(
      read(`../shared/${file}`),
      read(`../supabase/functions/_shared/domain/${file}`),
      `${file} copies must stay in sync`,
    )
  }
})

test('migration schema changes are repeatable, constrained and limited to verified tables', () => {
  assert.ok(migrationFlat.includes('ALTER TABLE public.quotation_requests ADD COLUMN IF NOT EXISTS idempotency_key uuid'))
  assert.ok(migrationFlat.includes('ADD COLUMN IF NOT EXISTS idempotency_fingerprint text'))
  assert.ok(migrationFlat.includes('ADD COLUMN IF NOT EXISTS submission_response_json jsonb'))
  assert.ok(migrationFlat.includes('CREATE UNIQUE INDEX IF NOT EXISTS quotation_requests_idempotency_key_idx ON public.quotation_requests (idempotency_key) WHERE idempotency_key IS NOT NULL'))
  assert.ok(migrationFlat.includes('quotation_requests_idempotency_shape_check'))
  assert.ok(migrationFlat.includes('char_length(idempotency_fingerprint) = 64'))
  assert.ok(migrationFlat.includes("translate(idempotency_fingerprint, '0123456789abcdef', '') = ''"))
  assert.ok(migrationFlat.includes("jsonb_typeof(submission_response_json) = 'object'"))

  assert.ok(migrationFlat.includes('ALTER TABLE public.email_notifications ADD COLUMN IF NOT EXISTS attempt_count integer NOT NULL DEFAULT 0'))
  assert.ok(migrationFlat.includes('ADD COLUMN IF NOT EXISTS max_attempts integer NOT NULL DEFAULT 5'))
  assert.ok(migrationFlat.includes('ADD COLUMN IF NOT EXISTS next_attempt_at timestamptz NOT NULL DEFAULT now()'))
  assert.ok(migrationFlat.includes('ADD COLUMN IF NOT EXISTS lease_token uuid'))
  assert.ok(migrationFlat.includes('ADD COLUMN IF NOT EXISTS lease_expires_at timestamptz'))
  assert.ok(migrationFlat.includes('ADD COLUMN IF NOT EXISTS last_attempt_at timestamptz'))
  assert.ok(migrationFlat.includes('CREATE INDEX IF NOT EXISTS email_notifications_pending_claim_idx ON public.email_notifications (next_attempt_at, created_at) WHERE status = \'pending\''))
  assert.ok(migrationFlat.includes('CREATE INDEX IF NOT EXISTS email_notifications_processing_lease_idx ON public.email_notifications (lease_expires_at) WHERE status = \'processing\''))
  assert.ok(migrationFlat.includes('email_notifications_attempt_count_check'))
  assert.ok(migrationFlat.includes('email_notifications_max_attempts_check'))
  assert.ok(migrationFlat.includes('email_notifications_lease_shape_check'))
  // Legacy processing rows without leases are normalised before adding the check.
  assert.ok(migrationFlat.includes('WHERE status = \'processing\' AND (lease_token IS NULL OR lease_expires_at IS NULL)'))
  assert.ok(migrationFlat.includes('Recovered legacy processing notification before worker lease migration.'))
})

test('all Stage 2B RPCs are SECURITY INVOKER, empty search_path and service_role only', () => {
  assert.equal(migration.includes('SECURITY DEFINER'), false, 'no Stage 2B function may be SECURITY DEFINER')
  for (const name of RPC_NAMES) {
    const fn = functionDefinition(name)
    assert.ok(fn.header.includes('LANGUAGE plpgsql'), `${name} language`)
    assert.ok(fn.header.includes('SECURITY INVOKER'), `${name} must be SECURITY INVOKER`)
    assert.ok(fn.flat.includes("SET search_path = ''"), `${name} must set empty search_path`)
    assert.match(
      migrationFlat,
      new RegExp(`REVOKE ALL ON FUNCTION public\\.${name}\\([^)]*\\) FROM public, anon, authenticated;`),
      `${name} must revoke PUBLIC/anon/authenticated`,
    )
    assert.match(
      migrationFlat,
      new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${name}\\([^)]*\\) TO service_role;`),
      `${name} must grant service_role only`,
    )
  }
  const grants = migrationFlat.match(/GRANT EXECUTE ON FUNCTION[^;]+;/g) || []
  assert.equal(grants.length, RPC_NAMES.length)
  assert.ok(grants.every((grant) => grant.endsWith('TO service_role;')), 'no execute grant to anon/authenticated/public')
  assert.equal(/GRANT (?!EXECUTE ON FUNCTION)[^;]+ TO (?:public|anon|authenticated)\b/.test(migrationFlat), false)
})

test('rate-limit RPC namespaces submission and confirmation counters over upload_rate_limits', () => {
  const fn = functionDefinition('check_api_rate_limit')
  assert.ok(fn.flat.includes('p_namespace !~ \'^[a-z][a-z0-9-]{0,39}$\''))
  assert.ok(fn.flat.includes('p_client_hash !~ \'^[0-9a-f]{64}$\''))
  assert.ok(fn.flat.includes('v_key := p_namespace || \':\' || p_client_hash;'))
  assert.ok(fn.flat.includes('INSERT INTO public.upload_rate_limits (ip_hash, request_count, window_start)'))
  assert.ok(fn.flat.includes('ON CONFLICT (ip_hash) DO UPDATE'))
  assert.ok(fn.flat.includes("interval '15 minutes'"))
  assert.ok(fn.flat.includes('RETURN v_count;'))
})

test('submission RPC enforces mandatory idempotency gate order before any write', () => {
  const fn = functionDefinition('submit_quotation_request')
  const order = [
    'IF p_idempotency_key IS NULL THEN',
    "p_idempotency_fingerprint !~ '^[0-9a-f]{64}$'",
    'pg_catalog.pg_advisory_xact_lock(',
    'pg_catalog.hashtextextended(p_idempotency_key::text, 0)',
    'FROM public.quotation_requests AS q',
    'IF v_existing_fingerprint IS DISTINCT FROM p_idempotency_fingerprint THEN',
    "RAISE EXCEPTION 'IDEMPOTENCY_KEY_PAYLOAD_MISMATCH'",
    'RETURN v_existing_response;',
  ]
  let previous = -1
  for (const token of order) {
    const index = fn.flat.indexOf(token)
    assert.ok(index >= 0, `missing idempotency token: ${token}`)
    assert.ok(index > previous, `idempotency gate order broken at: ${token}`)
    previous = index
  }
  const prefix = fn.flat.slice(0, fn.flat.indexOf('IDEMPOTENCY_KEY_PAYLOAD_MISMATCH'))
  assert.equal(/\b(?:INSERT INTO|UPDATE|DELETE FROM)\b/i.test(prefix), false, 'no writes before replay/mismatch')
  assert.ok(fn.flat.includes("IF v_existing_response IS NULL THEN RAISE EXCEPTION 'IDEMPOTENCY_RESPONSE_MISSING'; END IF;"))
})

test('submission RPC preserves reference, customer, service, line-item, history and outbox integrity', () => {
  const fn = functionDefinition('submit_quotation_request')
  // Reference year uses Nairobi local calendar and guards five-digit exhaustion.
  assert.ok(fn.flat.includes("EXTRACT(YEAR FROM (v_now AT TIME ZONE 'Africa/Nairobi'))::integer"))
  assert.ok(fn.flat.includes('INSERT INTO public.reference_sequences (year, last_value, updated_at)'))
  assert.ok(fn.flat.includes('ON CONFLICT (year) DO UPDATE SET'))
  assert.ok(fn.flat.includes('RETURNING last_value INTO v_sequence;'))
  assert.ok(fn.flat.includes('v_sequence > 99999'))
  assert.ok(fn.flat.includes("RAISE EXCEPTION 'REFERENCE_SEQUENCE_EXHAUSTED';"))
  assert.ok(fn.flat.includes("v_reference := 'REN-' || v_year::text || '-' || lpad(v_sequence::text, 5, '0');"))

  // Customer upsert is serialized around lower(email) and updates existing rows.
  assert.ok(fn.flat.includes("pg_catalog.hashtextextended('customer:' || v_customer_email, 0)"))
  assert.ok(fn.flat.includes('WHERE lower(c.email) = v_customer_email'))
  assert.ok(fn.flat.includes('INSERT INTO public.customers ( full_name, email, phone, company, created_at, updated_at )'))
  assert.ok(fn.flat.includes('UPDATE public.customers SET full_name = v_customer_name, email = v_customer_email'))

  // Snapshots preserve full estimate and config; line items store details_json extras.
  assert.ok(fn.flat.includes("'estimate_json'") === false)
  assert.ok(fn.flat.includes('p_estimate,'))
  assert.ok(fn.flat.includes('p_pricing_snapshot,'))
  assert.ok(fn.flat.includes('INSERT INTO public.quotation_services ('))
  assert.ok(fn.flat.includes('INSERT INTO public.quotation_line_items ('))
  assert.ok(fn.flat.includes("'detail', COALESCE(v_item->>'detail', '')"))
  assert.ok(fn.flat.includes("'unitRateHigh', v_line_unit_rate_high"))
  assert.ok(fn.flat.includes("'note', COALESCE(v_item->>'note', '')"))
  assert.ok(fn.flat.includes('NULLIF(v_item->>\'unitRateHigh\', \'\')::numeric(14,2)'))

  // Status history is customer-submitted with changed_by = NULL (nullable admin FK).
  assert.match(
    fn.flat,
    /INSERT INTO public\.quotation_status_history \( request_id, status, note, changed_by, created_at \) VALUES \( v_request_id, 'New', 'Quotation request submitted via Project Builder\.', NULL, v_now \);/,
  )

  // Transactional internal + customer acknowledgement outbox rows.
  assert.ok(fn.flat.includes('INSERT INTO public.email_notifications ( request_id, kind, recipient, subject, status, attempt_count, max_attempts, next_attempt_at, created_at )'))
  assert.equal((fn.flat.match(/'pending', 0, 5, v_now, v_now/g) || []).length, 2)
  assert.ok(fn.flat.includes("v_request_id, 'internal', v_internal_recipient,"))
  assert.ok(fn.flat.includes("v_request_id, 'customer_ack', v_customer_email,"))
})

test('submission RPC claims attachments atomically in sorted lock order and rejects invalid/expired/reused files', () => {
  const fn = functionDefinition('submit_quotation_request')
  assert.ok(fn.flat.includes('jsonb_array_length(p_attachments) > 8'))
  assert.ok(fn.flat.includes("RAISE EXCEPTION 'ATTACHMENT_LIMIT_EXCEEDED';"))
  // Validation pass then sorted row-lock order avoids opposite-order deadlocks.
  assert.ok(fn.flat.includes('v_attachments_validated jsonb := \'[]\'::jsonb;'))
  assert.ok(fn.flat.includes('ORDER BY (e.value->>\'id\')::uuid, e.ord'))
  assert.ok(fn.flat.includes('FROM public.quotation_attachments AS a WHERE a.id = v_attachment_id FOR UPDATE;'))
  assert.ok(fn.flat.includes("v_attachment_row.status <> 'pending'"))
  assert.ok(fn.flat.includes('v_attachment_row.request_id IS NOT NULL'))
  assert.ok(fn.flat.includes('v_attachment_row.deletion_started_at IS NOT NULL'))
  assert.ok(fn.flat.includes('v_attachment_row.upload_token_hash <> v_attachment_token_hash'))
  assert.ok(fn.flat.includes('v_attachment_row.expires_at <= v_now'))
  assert.ok(fn.flat.includes('UPDATE public.quotation_attachments SET request_id = v_request_id, status = \'attached\', attached_at = v_now WHERE id = v_attachment_id AND status = \'pending\' AND request_id IS NULL AND deletion_started_at IS NULL AND upload_token_hash = v_attachment_token_hash AND expires_at > v_now;'))
  assert.ok(fn.flat.includes('GET DIAGNOSTICS v_claimed_rows = ROW_COUNT'))
  for (const token of ['ATTACHMENT_UNAVAILABLE', 'ATTACHMENT_INVALID', 'ATTACHMENT_EXPIRED', 'INVALID_ATTACHMENTS']) {
    assert.ok(fn.flat.includes(`'${token}'`), `missing attachment error ${token}`)
  }
})

test('public confirmation RPC returns only the approved non-PII contract', () => {
  const fn = functionDefinition('get_public_quotation_confirmation')
  assert.ok(fn.flat.includes('v_reference !~ \'^REN-[0-9]{4}-[0-9]{5}$\''))
  assert.ok(fn.flat.includes('WHERE q.reference = v_reference'))
  assert.ok(fn.flat.includes("'reference', v_row.reference"))
  assert.ok(fn.flat.includes("'createdAt'"))
  assert.ok(fn.flat.includes("'projectType', v_row.project_type"))
  assert.ok(fn.flat.includes("'projectTypeLabel'"))
  assert.ok(fn.flat.includes("'services', v_services"))
  assert.ok(fn.flat.includes("'location', COALESCE(v_row.specifications_json->'details'->>'location', '')"))
  assert.ok(fn.flat.includes("'estimate', jsonb_build_object("))
  for (const key of ["'currency'", "'total'", "'totalHigh'", "'hasRange'", "'manualAssessmentRequired'", "'total', COALESCE((v_row.estimate_json->>'total')::numeric, 0)"]) {
    assert.ok(fn.flat.includes(key), `confirmation estimate key ${key}`)
  }
  for (const pii of ['customer_id', 'customers', 'customerName', 'customerEmail', 'full_name', 'phone', 'company', "'email'"]) {
    assert.equal(fn.body.includes(pii), false, `confirmation must not expose ${pii}`)
  }
  assert.equal(fn.body.includes('baseCostHigh'), false)
  assert.equal(fn.body.includes('pricing_snapshot_json'), false)
})

test('email worker RPCs implement lease claims, renewal, fencing, retries, terminal states and recovery', () => {
  const claim = functionDefinition('claim_email_notifications')
  assert.ok(claim.header.includes('p_limit integer DEFAULT 10'))
  assert.ok(claim.header.includes('p_lease_seconds integer DEFAULT 120'))
  assert.ok(claim.flat.includes('LEAST(COALESCE(p_limit, 10), 50)'))
  assert.ok(claim.flat.includes('LEAST(COALESCE(p_lease_seconds, 120), 600)'))
  assert.ok(claim.flat.includes("n.status = 'pending'"))
  assert.ok(claim.flat.includes('n.next_attempt_at <= pg_catalog.now()'))
  assert.ok(claim.flat.includes('n.attempt_count < n.max_attempts'))
  assert.ok(claim.flat.includes('FOR UPDATE SKIP LOCKED'))
  assert.ok(claim.flat.includes('LIMIT v_limit'))
  assert.ok(claim.flat.includes("status = 'processing'"))
  assert.ok(claim.flat.includes('attempt_count = n.attempt_count + 1'))
  assert.ok(claim.flat.includes('lease_token = pg_catalog.gen_random_uuid()'))
  assert.ok(claim.flat.includes('lease_expires_at = pg_catalog.now() + pg_catalog.make_interval(secs => v_lease_seconds)'))
  assert.ok(claim.flat.includes('last_attempt_at = pg_catalog.now()'))

  const renew = functionDefinition('renew_email_notification_lease')
  assert.ok(renew.flat.includes("n.status = 'processing'"))
  assert.ok(renew.flat.includes('n.lease_token = p_lease_token'))
  assert.ok(renew.flat.includes('n.lease_expires_at > pg_catalog.now()'))
  assert.ok(renew.flat.includes('RETURN FOUND;'))

  const complete = functionDefinition('complete_email_notification')
  assert.ok(complete.flat.includes("SET status = 'sent'"))
  assert.ok(complete.flat.includes('message_id = NULLIF'))
  assert.ok(complete.flat.includes('error = NULL'))
  assert.ok(complete.flat.includes('sent_at = pg_catalog.now()'))
  assert.ok(complete.flat.includes('lease_token = NULL'))
  assert.ok(complete.flat.includes('lease_expires_at = NULL'))
  assert.ok(complete.flat.includes("n.status = 'processing'"))
  assert.ok(complete.flat.includes('n.lease_token = p_lease_token'))
  assert.ok(complete.flat.includes('n.lease_expires_at > pg_catalog.now()'))
  assert.ok(complete.flat.includes('RETURN FOUND;'))

  const fail = functionDefinition('fail_email_notification')
  assert.ok(fail.flat.includes("p_final_status = 'not_configured'"))
  assert.ok(fail.flat.includes("v_status := 'not_configured';"))
  assert.ok(fail.flat.includes("OR v_row.attempt_count >= v_row.max_attempts"))
  assert.ok(fail.flat.includes("v_status := 'failed';"))
  assert.ok(fail.flat.includes("v_status := 'pending';"))
  assert.ok(fail.flat.includes("'stale_lease'"))
  assert.ok(fail.flat.includes('v_backoff_seconds := LEAST('))
  assert.ok(fail.flat.includes('v_row.lease_token IS DISTINCT FROM p_lease_token'))
  assert.ok(fail.flat.includes('v_row.lease_expires_at <= pg_catalog.now()'))
  assert.ok(fail.flat.includes('lease_token = NULL'))
  assert.ok(fail.flat.includes('lease_expires_at = NULL'))
  assert.ok(fail.flat.includes("WHEN 'pending' THEN 'retry'"))

  const recover = functionDefinition('recover_expired_email_leases')
  assert.ok(recover.flat.includes("n.status = 'processing'"))
  assert.ok(recover.flat.includes('n.lease_expires_at IS NULL OR n.lease_expires_at <= pg_catalog.now()'))
  assert.ok(recover.flat.includes('FOR UPDATE SKIP LOCKED'))
  assert.ok(recover.flat.includes("WHEN n.attempt_count >= n.max_attempts THEN 'failed'"))
  assert.ok(recover.flat.includes("ELSE 'pending'"))
  assert.ok(recover.flat.includes('lease_token = NULL'))
  assert.ok(recover.flat.includes('lease_expires_at = NULL'))
  assert.ok(recover.flat.includes('RETURN v_recovered;'))
})

test('quotes Edge Function keeps service-role pricing/validation server-side and enforces idempotency/rate limits', () => {
  assert.ok(quotesSource.includes("Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')"))
  assert.equal(quotesSource.includes('SUPABASE_ANON_KEY'), false)
  assert.ok(quotesSource.includes("eq('is_active', true)"))
  assert.ok(quotesSource.includes('calculateEstimate({ services, configs }, pricing)'))
  assert.ok(quotesSource.includes('computeSubmissionFingerprint'))
  assert.ok(quotesSource.includes("req.headers.get('idempotency-key')"))
  assert.ok(quotesSource.includes('isValidIdempotencyKey'))
  assert.ok(quotesSource.includes('p_idempotency_key: idempotencyKey'))
  assert.ok(quotesSource.includes('p_idempotency_fingerprint: fingerprint'))
  assert.ok(quotesSource.includes("'submit_quotation_request'"))
  assert.ok(quotesSource.includes("'get_public_quotation_confirmation'"))
  assert.ok(quotesSource.includes("'check_api_rate_limit'"))
  assert.ok(quotesSource.includes("'quotation-submit'"))
  assert.ok(quotesSource.includes("'quotation-confirm'"))
  assert.ok(quotesSource.includes('SUBMIT_RATE_LIMIT = 30'))
  assert.ok(quotesSource.includes('CONFIRM_RATE_LIMIT = 120'))
  assert.ok(quotesSource.includes('MAX_BODY_BYTES = 1_000_000'))
  assert.ok(quotesSource.includes('MAX_ATTACHMENTS = 8'))
  assert.ok(quotesSource.includes('application/json'))
  assert.ok(quotesSource.includes('IDEMPOTENCY_KEY_PAYLOAD_MISMATCH'))
  assert.ok(quotesSource.includes('ATTACHMENT_EXPIRED'))
  assert.ok(quotesSource.includes('ATTACHMENT_INVALID'))
  assert.ok(quotesSource.includes('ATTACHMENT_UNAVAILABLE'))
  assert.ok(quotesSource.includes('REFERENCE_SEQUENCE_EXHAUSTED'))
  assert.ok(quotesSource.includes("'https://isaactheskipper.github.io'"))
  assert.equal(quotesSource.includes("Access-Control-Allow-Origin': '*'"), false)
  assert.equal(quotesSource.includes('body.total'), false)
  assert.equal(quotesSource.includes('body.estimate'), false)
  assert.equal(quotesSource.includes('body.pricingVersion'), false)
  assert.ok(quotesSource.includes('p_emails_configured: mailConfig.configured'))
  assert.ok(quotesSource.includes('Idempotency-Key'))
  assert.ok(quotesSource.includes('req.method === POST'.replace('=== POST', "=== 'POST'")))
  assert.ok(quotesSource.includes("if (req.method !== 'GET')") === false)
  assert.ok(quotesSource.includes("return errorResponse('Method not allowed.', 405, origin)"))
  assert.ok(quotesSource.includes("sanitizeEmailError"))
})

test('email worker Edge Function is private, secret-checked, bounded, sanitized and truthful when unconfigured', () => {
  assert.ok(workerSource.includes("Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')"))
  assert.equal(workerSource.includes('SUPABASE_ANON_KEY'), false)
  assert.equal(workerSource.includes('Access-Control-Allow-Origin'), false)
  assert.ok(workerSource.includes("if (req.method !== 'POST')"))
  assert.ok(workerSource.includes("const WORKER_SECRET_ENV = 'EMAIL_WORKER_SECRET'"))
  assert.ok(workerSource.includes("const WORKER_SECRET_HEADER = 'x-worker-secret'"))
  assert.ok(workerSource.includes('constantTimeEq(providedSecret, workerSecret)'))
  assert.ok(workerSource.includes('EMAIL_WORKER_SECRET'))
  assert.ok(workerSource.includes("rpc(\n    'recover_expired_email_leases'"))
  assert.ok(workerSource.includes("'claim_email_notifications'"))
  assert.ok(workerSource.includes("'renew_email_notification_lease'"))
  assert.ok(workerSource.includes("'complete_email_notification'"))
  assert.ok(workerSource.includes("'fail_email_notification'"))
  assert.ok(workerSource.includes("'not_configured'"))
  assert.ok(workerSource.includes('SMTP_CONNECTION_TIMEOUT_MS'))
  assert.ok(workerSource.includes('SMTP_GREETING_TIMEOUT_MS'))
  assert.ok(workerSource.includes('SMTP_SOCKET_TIMEOUT_MS'))
  assert.ok(workerSource.includes('SMTP_SEND_TIMEOUT_MS'))
  assert.ok(workerSource.includes('connectionTimeout'))
  assert.ok(workerSource.includes('greetingTimeout'))
  assert.ok(workerSource.includes('socketTimeout'))
  assert.ok(workerSource.includes('MAX_INVOCATION_MS = 45_000'))
  assert.ok(workerSource.includes('BATCH_LIMIT = 5'))
  assert.ok(workerSource.includes('transport.close?.()'))
  assert.ok(workerSource.includes('sanitizeEmailError'))
  assert.equal(workerSource.includes('console.log'), false)
})

test('shared email templates are used by Node and sanitize all stored/logged errors', () => {
  assert.ok(serverEmailSource.includes("from '../supabase/functions/_shared/email-templates.js'"))
  assert.ok(serverEmailSource.includes('buildInternalEmail'))
  assert.ok(serverEmailSource.includes('buildCustomerEmail'))
  assert.ok(serverEmailSource.includes('resolveMailConfig'))
  assert.equal(serverEmailSource.includes('function buildInternalEmail'), false)
  assert.ok(emailTemplatesSource.includes('export function resolveMailConfig'))
  assert.ok(emailTemplatesSource.includes('export function buildQuotationNotificationMessage'))
  assert.ok(emailTemplatesSource.includes('export function sanitizeEmailError'))
  assert.ok(emailTemplatesSource.includes("replace(/[\\r\\n\\t]+/g, ' ')"))
  assert.ok(emailTemplatesSource.includes("[REDACTED_CREDENTIALS]"))
  assert.ok(emailTemplatesSource.includes('[REDACTED_TOKEN]'))
  assert.ok(emailTemplatesSource.includes('[REDACTED_EMAIL]'))
})

test('function config, environment template and Pages workflow keep Stage 2B opt-in', () => {
  for (const name of ['pricing-config', 'uploads', 'cleanup-uploads', 'quotes', 'email-worker']) {
    assert.match(
      configToml,
      new RegExp(`\\[functions\\.${name}\\]\\s+verify_jwt = false`),
      `${name} verify_jwt = false`,
    )
  }
  assert.ok(/^VITE_SUPABASE_QUOTES_ENABLED=false$/m.test(envExample))
  assert.ok(pagesWorkflow.includes('VITE_SUPABASE_QUOTES_ENABLED: ${{ vars.VITE_SUPABASE_QUOTES_ENABLED }}'))
  assert.equal(envExample.includes('SUPABASE_SERVICE_ROLE_KEY='), false)
  assert.equal(envExample.includes('EMAIL_WORKER_SECRET='), false)
})
