-- Migration: Stage 2B — quotation submission, public confirmation and email worker
-- Supabase project: zwqoqtqpfcytnqqnqalt
--
-- This file is for local documentation and future remote execution.
-- DO NOT execute against remote Supabase without review.
--
-- Adds:
--   1. Idempotency columns, unique index and shape check on quotation_requests.
--   2. Lease/retry fields and worker indexes on email_notifications.
--   3. public.check_api_rate_limit(text, text) namespaced over upload_rate_limits.
--   4. public.submit_quotation_request(...) transactional submission RPC.
--   5. public.get_public_quotation_confirmation(text) non-PII confirmation RPC.
--   6. Token-fenced email outbox worker RPCs:
--        claim_email_notifications
--        renew_email_notification_lease
--        complete_email_notification
--        fail_email_notification
--        recover_expired_email_leases
--
-- Every RPC is SECURITY INVOKER, SET search_path = '', references objects with
-- explicit schema qualification, is revoked from PUBLIC/anon/authenticated and
-- is executable by service_role only.
--
-- Apply remotely via: supabase db push (or equivalent)

/* ------------------------------------------------------------------------- */
/* 1. Quotation request idempotency                                           */
/* ------------------------------------------------------------------------- */

ALTER TABLE public.quotation_requests
  ADD COLUMN IF NOT EXISTS idempotency_key uuid,
  ADD COLUMN IF NOT EXISTS idempotency_fingerprint text,
  ADD COLUMN IF NOT EXISTS submission_response_json jsonb;

CREATE UNIQUE INDEX IF NOT EXISTS quotation_requests_idempotency_key_idx
  ON public.quotation_requests (idempotency_key)
  WHERE idempotency_key IS NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.quotation_requests'::regclass
      AND conname = 'quotation_requests_idempotency_shape_check'
  ) THEN
    ALTER TABLE public.quotation_requests
      ADD CONSTRAINT quotation_requests_idempotency_shape_check
      CHECK (
        (
          idempotency_key IS NULL
          AND idempotency_fingerprint IS NULL
          AND submission_response_json IS NULL
        )
        OR (
          idempotency_key IS NOT NULL
          AND idempotency_fingerprint IS NOT NULL
          AND submission_response_json IS NOT NULL
          AND char_length(idempotency_fingerprint) = 64
          AND translate(idempotency_fingerprint, '0123456789abcdef', '') = ''
          AND jsonb_typeof(submission_response_json) = 'object'
        )
      );
  END IF;
END
$$;

/* ------------------------------------------------------------------------- */
/* 2. Email outbox lease/retry fields                                         */
/* ------------------------------------------------------------------------- */

ALTER TABLE public.email_notifications
  ADD COLUMN IF NOT EXISTS attempt_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS max_attempts integer NOT NULL DEFAULT 5,
  ADD COLUMN IF NOT EXISTS next_attempt_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS lease_token uuid,
  ADD COLUMN IF NOT EXISTS lease_expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_attempt_at timestamptz;

-- Preflight: legacy/manual 'processing' rows without a worker lease cannot
-- satisfy the lease shape check and no worker could ever finish them. Return
-- them to truthful pending/failed states before adding the constraint.
UPDATE public.email_notifications
SET status = CASE WHEN attempt_count >= max_attempts THEN 'failed' ELSE 'pending' END,
    next_attempt_at = pg_catalog.now(),
    lease_token = NULL,
    lease_expires_at = NULL,
    error = COALESCE(
      error,
      'Recovered legacy processing notification before worker lease migration.'
    )
WHERE status = 'processing'
  AND (lease_token IS NULL OR lease_expires_at IS NULL);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.email_notifications'::regclass
      AND conname = 'email_notifications_attempt_count_check'
  ) THEN
    ALTER TABLE public.email_notifications
      ADD CONSTRAINT email_notifications_attempt_count_check
      CHECK (attempt_count >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.email_notifications'::regclass
      AND conname = 'email_notifications_max_attempts_check'
  ) THEN
    ALTER TABLE public.email_notifications
      ADD CONSTRAINT email_notifications_max_attempts_check
      CHECK (max_attempts >= 1);
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint
    WHERE conrelid = 'public.email_notifications'::regclass
      AND conname = 'email_notifications_lease_shape_check'
  ) THEN
    ALTER TABLE public.email_notifications
      ADD CONSTRAINT email_notifications_lease_shape_check
      CHECK (
        status <> 'processing'
        OR (lease_token IS NOT NULL AND lease_expires_at IS NOT NULL)
      );
  END IF;
END
$$;

-- Safe, immutable partial predicates for the outbox worker.
CREATE INDEX IF NOT EXISTS email_notifications_pending_claim_idx
  ON public.email_notifications (next_attempt_at, created_at)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS email_notifications_processing_lease_idx
  ON public.email_notifications (lease_expires_at)
  WHERE status = 'processing';

/* ------------------------------------------------------------------------- */
/* 3. Namespaced public API rate limiting                                     */
/* ------------------------------------------------------------------------- */

-- Reuses public.upload_rate_limits with a namespaced key
-- '<namespace>:<64-hex-client-hash>' so quotation submission and confirmation
-- windows never collide with upload limits or each other. The caller decides
-- whether the returned count exceeds its own budget.
CREATE OR REPLACE FUNCTION public.check_api_rate_limit(
  p_namespace text,
  p_client_hash text
)
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_key text;
  v_count integer;
BEGIN
  IF p_namespace IS NULL OR p_namespace !~ '^[a-z][a-z0-9-]{0,39}$' THEN
    RAISE EXCEPTION 'INVALID_RATE_LIMIT_NAMESPACE';
  END IF;
  IF p_client_hash IS NULL OR p_client_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'INVALID_RATE_LIMIT_CLIENT_HASH';
  END IF;

  v_key := p_namespace || ':' || p_client_hash;

  INSERT INTO public.upload_rate_limits (ip_hash, request_count, window_start)
  VALUES (v_key, 1, pg_catalog.now())
  ON CONFLICT (ip_hash) DO UPDATE SET
    request_count = CASE
      WHEN public.upload_rate_limits.window_start > pg_catalog.now() - interval '15 minutes'
      THEN public.upload_rate_limits.request_count + 1
      ELSE 1
    END,
    window_start = CASE
      WHEN public.upload_rate_limits.window_start > pg_catalog.now() - interval '15 minutes'
      THEN public.upload_rate_limits.window_start
      ELSE pg_catalog.now()
    END,
    updated_at = pg_catalog.now()
  RETURNING request_count INTO v_count;

  RETURN v_count;
END;
$$;

/* ------------------------------------------------------------------------- */
/* 4. Transactional quotation submission                                      */
/* ------------------------------------------------------------------------- */

-- Handles idempotency, reference generation, customer upsert, quotation +
-- service + line-item + attachment claim + status history + notification
-- outbox inserts, and canonical response snapshot in one transaction.
--
-- p_services items are server-calculated (Edge Function) objects:
--   { key, specifications, lineItems, subtotal, subtotalHigh,
--     manualReviewRequired }
-- p_attachments items are { id, tokenHash } where tokenHash is the SHA-256
-- hex digest of the upload token (raw tokens are never sent to PostgreSQL).
CREATE OR REPLACE FUNCTION public.submit_quotation_request(
  p_idempotency_key uuid,
  p_idempotency_fingerprint text,
  p_project_type text,
  p_configs jsonb,
  p_details jsonb,
  p_customer jsonb,
  p_services jsonb,
  p_attachments jsonb,
  p_pricing_snapshot jsonb,
  p_pricing_version text,
  p_estimate jsonb,
  p_internal_recipient text,
  p_emails_configured boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_now timestamptz;
  v_now_iso text;
  v_existing_response jsonb;
  v_existing_fingerprint text;
  v_customer_id uuid;
  v_customer_name text;
  v_customer_email text;
  v_customer_phone text;
  v_customer_company text;
  v_location text;
  v_internal_recipient text;
  v_year integer;
  v_sequence bigint;
  v_reference text;
  v_request_id uuid;
  v_service jsonb;
  v_item jsonb;
  v_service_key text;
  v_service_label text;
  v_service_subtotal numeric(14,2);
  v_service_subtotal_high numeric(14,2);
  v_services_response jsonb := '[]'::jsonb;
  v_services_label text := '';
  v_seen_services text[] := ARRAY[]::text[];
  v_specifications jsonb;
  v_response jsonb;
  v_attachment jsonb;
  v_attachments_validated jsonb := '[]'::jsonb;
  v_attachment_id uuid;
  v_attachment_token_hash text;
  v_attachment_row record;
  v_claimed_rows integer;
  v_seen_ids uuid[] := ARRAY[]::uuid[];
  v_total numeric(14,2);
  v_total_high numeric(14,2);
  v_base_low numeric(14,2);
  v_base_high numeric(14,2);
  v_contingency numeric(14,2);
  v_contingency_high numeric(14,2);
  v_vat numeric(14,2);
  v_vat_high numeric(14,2);
  v_vat_rate numeric;
  v_subtotal numeric(14,2);
  v_subtotal_high numeric(14,2);
  v_has_range boolean;
  v_manual_assessment boolean;
  v_manual_review boolean;
  v_contingency_applied boolean;
  v_vat_enabled boolean;
  v_pricing_status text;
  v_line_amount numeric(14,2);
  v_line_amount_low numeric(14,2);
  v_line_amount_high numeric(14,2);
  v_line_quantity numeric(14,3);
  v_line_unit_rate numeric(14,2);
  v_line_unit_rate_high numeric(14,2);
  v_line_details jsonb;
BEGIN
  ---------------------------------------------------------------------------
  -- Mandatory idempotency gate. No writes occur before replay/mismatch
  -- detection. Replays return the original stored canonical response.
  ---------------------------------------------------------------------------
  IF p_idempotency_key IS NULL THEN
    RAISE EXCEPTION 'IDEMPOTENCY_KEY_REQUIRED';
  END IF;

  IF p_idempotency_fingerprint IS NULL
     OR p_idempotency_fingerprint !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'IDEMPOTENCY_FINGERPRINT_INVALID';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_idempotency_key::text, 0)
  );

  SELECT q.submission_response_json, q.idempotency_fingerprint
    INTO v_existing_response, v_existing_fingerprint
  FROM public.quotation_requests AS q
  WHERE q.idempotency_key = p_idempotency_key
  LIMIT 1;

  IF FOUND THEN
    IF v_existing_fingerprint IS DISTINCT FROM p_idempotency_fingerprint THEN
      RAISE EXCEPTION 'IDEMPOTENCY_KEY_PAYLOAD_MISMATCH';
    END IF;
    IF v_existing_response IS NULL THEN
      RAISE EXCEPTION 'IDEMPOTENCY_RESPONSE_MISSING';
    END IF;
    RETURN v_existing_response;
  END IF;

  ---------------------------------------------------------------------------
  -- New submission validation. Edge Function already performs the full
  -- validation and server-authoritative pricing calculation; these checks
  -- keep the RPC safe against malformed direct service-role calls.
  ---------------------------------------------------------------------------
  IF p_project_type IS NULL
     OR p_project_type NOT IN ('residential', 'commercial') THEN
    RAISE EXCEPTION 'INVALID_PROJECT_TYPE';
  END IF;

  IF p_configs IS NULL OR jsonb_typeof(p_configs) <> 'object' THEN
    RAISE EXCEPTION 'INVALID_CONFIGS';
  END IF;
  IF p_details IS NULL OR jsonb_typeof(p_details) <> 'object' THEN
    RAISE EXCEPTION 'INVALID_DETAILS';
  END IF;
  IF p_customer IS NULL OR jsonb_typeof(p_customer) <> 'object' THEN
    RAISE EXCEPTION 'INVALID_CUSTOMER';
  END IF;
  IF p_services IS NULL
     OR jsonb_typeof(p_services) <> 'array'
     OR jsonb_array_length(p_services) = 0 THEN
    RAISE EXCEPTION 'INVALID_SERVICES';
  END IF;
  IF p_attachments IS NULL OR jsonb_typeof(p_attachments) <> 'array' THEN
    RAISE EXCEPTION 'INVALID_ATTACHMENTS';
  END IF;
  IF jsonb_array_length(p_attachments) > 8 THEN
    RAISE EXCEPTION 'ATTACHMENT_LIMIT_EXCEEDED';
  END IF;
  IF p_pricing_snapshot IS NULL OR jsonb_typeof(p_pricing_snapshot) <> 'object' THEN
    RAISE EXCEPTION 'INVALID_PRICING_SNAPSHOT';
  END IF;
  IF p_pricing_version IS NULL OR btrim(p_pricing_version) = '' THEN
    RAISE EXCEPTION 'INVALID_PRICING_VERSION';
  END IF;
  IF p_pricing_version <> COALESCE(p_pricing_snapshot->>'version', '') THEN
    RAISE EXCEPTION 'INVALID_PRICING_VERSION';
  END IF;
  IF p_estimate IS NULL OR jsonb_typeof(p_estimate) <> 'object' THEN
    RAISE EXCEPTION 'INVALID_ESTIMATE';
  END IF;
  IF COALESCE(p_estimate->>'pricingVersion', '') <> p_pricing_version THEN
    RAISE EXCEPTION 'INVALID_ESTIMATE';
  END IF;

  v_customer_name := btrim(COALESCE(p_customer->>'name', ''));
  v_customer_email := lower(btrim(COALESCE(p_customer->>'email', '')));
  v_customer_phone := btrim(COALESCE(p_customer->>'phone', ''));
  v_customer_company := NULLIF(btrim(COALESCE(p_customer->>'company', '')), '');
  IF v_customer_name = '' OR v_customer_email = '' OR v_customer_phone = '' THEN
    RAISE EXCEPTION 'INVALID_CUSTOMER';
  END IF;

  v_location := btrim(COALESCE(p_details->>'location', ''));
  IF v_location = ''
     OR btrim(COALESCE(p_details->>'address', '')) = '' THEN
    RAISE EXCEPTION 'INVALID_DETAILS';
  END IF;

  v_internal_recipient := btrim(COALESCE(p_internal_recipient, ''));
  IF v_internal_recipient = '' THEN
    RAISE EXCEPTION 'INVALID_NOTIFICATION_RECIPIENT';
  END IF;

  -- One transaction timestamp drives every generated timestamp/reference.
  v_now := pg_catalog.now();
  v_now_iso := to_char(v_now AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');

  v_total := COALESCE((p_estimate->>'total')::numeric, 0);
  v_total_high := COALESCE((p_estimate->>'totalHigh')::numeric, 0);
  v_base_low := COALESCE((p_estimate->>'baseCost')::numeric, 0);
  v_base_high := COALESCE((p_estimate->>'baseCostHigh')::numeric, 0);
  v_contingency := COALESCE((p_estimate->'contingency'->>'amount')::numeric, 0);
  v_contingency_high := COALESCE((p_estimate->'contingency'->>'amountHigh')::numeric, 0);
  v_vat := COALESCE((p_estimate->'vat'->>'amount')::numeric, 0);
  v_vat_high := COALESCE((p_estimate->'vat'->>'amountHigh')::numeric, 0);
  v_vat_rate := COALESCE((p_estimate->'vat'->>'rate')::numeric, 0);
  v_subtotal := COALESCE((p_estimate->>'subtotal')::numeric, 0);
  v_subtotal_high := COALESCE((p_estimate->>'subtotalHigh')::numeric, 0);
  v_has_range := COALESCE((p_estimate->>'hasRange')::boolean, false);
  v_manual_assessment := COALESCE((p_estimate->>'manualAssessmentRequired')::boolean, false);
  v_manual_review := COALESCE((p_estimate->>'manualReviewRequired')::boolean, false);
  v_contingency_applied := COALESCE((p_estimate->'contingency'->>'applied')::boolean, false);
  v_vat_enabled := COALESCE((p_estimate->'vat'->>'enabled')::boolean, false);
  v_pricing_status := COALESCE(
    NULLIF(btrim(p_estimate->>'pricingStatus'), ''),
    NULLIF(btrim(p_pricing_snapshot->>'status'), ''),
    'UNAPPROVED'
  );

  ---------------------------------------------------------------------------
  -- Validate and collect service projection for the canonical response.
  ---------------------------------------------------------------------------
  FOR v_service IN
    SELECT e.value
    FROM jsonb_array_elements(p_services) WITH ORDINALITY AS e(value, ord)
    ORDER BY e.ord
  LOOP
    IF jsonb_typeof(v_service) <> 'object' THEN
      RAISE EXCEPTION 'INVALID_SERVICES';
    END IF;

    v_service_key := btrim(COALESCE(v_service->>'key', ''));
    v_service_label := CASE v_service_key
      WHEN 'kitchens' THEN 'Kitchens'
      WHEN 'wardrobes' THEN 'Wardrobes'
      WHEN 'cnc' THEN 'CNC Services'
      WHEN 'furniture' THEN 'Furniture'
      WHEN 'fitouts' THEN 'Interior Fit-outs'
      ELSE NULL
    END;

    IF v_service_label IS NULL OR v_service_key = ANY (v_seen_services) THEN
      RAISE EXCEPTION 'INVALID_SERVICES';
    END IF;
    v_seen_services := array_append(v_seen_services, v_service_key);

    IF v_service->'specifications' IS NULL
       OR jsonb_typeof(v_service->'specifications') <> 'array'
       OR v_service->'lineItems' IS NULL
       OR jsonb_typeof(v_service->'lineItems') <> 'array' THEN
      RAISE EXCEPTION 'INVALID_SERVICES';
    END IF;

    v_services_response := v_services_response || jsonb_build_array(
      jsonb_build_object('key', v_service_key, 'label', v_service_label)
    );
    IF v_services_label = '' THEN
      v_services_label := v_service_label;
    ELSE
      v_services_label := v_services_label || ', ' || v_service_label;
    END IF;
  END LOOP;

  ---------------------------------------------------------------------------
  -- Customer upsert serialized per lower(email) via advisory lock. The
  -- existing unique expression index customers_email_lower_idx remains the
  -- final integrity guard.
  ---------------------------------------------------------------------------
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('customer:' || v_customer_email, 0)
  );

  SELECT c.id
    INTO v_customer_id
  FROM public.customers AS c
  WHERE lower(c.email) = v_customer_email
  LIMIT 1
  FOR UPDATE;

  IF v_customer_id IS NULL THEN
    INSERT INTO public.customers (
      full_name, email, phone, company, created_at, updated_at
    ) VALUES (
      v_customer_name, v_customer_email, v_customer_phone, v_customer_company,
      v_now, v_now
    )
    RETURNING id INTO v_customer_id;
  ELSE
    UPDATE public.customers
    SET full_name = v_customer_name,
        email = v_customer_email,
        phone = v_customer_phone,
        company = v_customer_company,
        updated_at = v_now
    WHERE id = v_customer_id;
  END IF;

  ---------------------------------------------------------------------------
  -- Reference generation: Nairobi calendar year, atomic sequence upsert,
  -- protected against exhausting the five-digit REN-YYYY-NNNNN space.
  ---------------------------------------------------------------------------
  v_year := EXTRACT(YEAR FROM (v_now AT TIME ZONE 'Africa/Nairobi'))::integer;

  INSERT INTO public.reference_sequences (year, last_value, updated_at)
  VALUES (v_year, 1, v_now)
  ON CONFLICT (year) DO UPDATE SET
    last_value = public.reference_sequences.last_value + 1,
    updated_at = EXCLUDED.updated_at
  RETURNING last_value INTO v_sequence;

  IF v_sequence IS NULL OR v_sequence < 1 OR v_sequence > 99999 THEN
    RAISE EXCEPTION 'REFERENCE_SEQUENCE_EXHAUSTED';
  END IF;

  v_reference := 'REN-' || v_year::text || '-' || lpad(v_sequence::text, 5, '0');

  ---------------------------------------------------------------------------
  -- Stored request specifications keep the legacy snapshot shape.
  ---------------------------------------------------------------------------
  v_specifications := jsonb_build_object(
    'projectType', p_project_type,
    'services', (
      SELECT COALESCE(jsonb_agg(e.value->>'key' ORDER BY e.ord), '[]'::jsonb)
      FROM jsonb_array_elements(p_services) WITH ORDINALITY AS e(value, ord)
    ),
    'configs', p_configs,
    'details', jsonb_build_object(
      'location', btrim(COALESCE(p_details->>'location', '')),
      'address', btrim(COALESCE(p_details->>'address', '')),
      'budget', btrim(COALESCE(p_details->>'budget', '')),
      'notes', btrim(COALESCE(p_details->>'notes', ''))
    )
  );

  ---------------------------------------------------------------------------
  -- Canonical POST response snapshot (legacy contract, original timestamps
  -- and submission-time email-configured flag preserved for exact replay).
  ---------------------------------------------------------------------------
  v_response := jsonb_build_object(
    'reference', v_reference,
    'createdAt', v_now_iso,
    'projectType', p_project_type,
    'projectTypeLabel', CASE p_project_type
      WHEN 'residential' THEN 'Residential'
      WHEN 'commercial' THEN 'Commercial'
      ELSE 'Not selected'
    END,
    'services', v_services_response,
    'location', v_location,
    'customerName', v_customer_name,
    'customerEmail', v_customer_email,
    'estimate', jsonb_build_object(
      'currency', 'KES',
      'total', v_total,
      'totalHigh', v_total_high,
      'hasRange', v_has_range,
      'manualAssessmentRequired', v_manual_assessment,
      'manualReviewRequired', v_manual_review,
      'baseCost', v_base_low,
      'baseCostHigh', v_base_high,
      'contingencyApplied', v_contingency_applied,
      'contingencyAmount', v_contingency,
      'contingencyAmountHigh', v_contingency_high,
      'vatEnabled', v_vat_enabled,
      'vatAmount', v_vat,
      'vatAmountHigh', v_vat_high,
      'vatRate', v_vat_rate,
      'subtotal', v_subtotal,
      'subtotalHigh', v_subtotal_high,
      'pricingVersion', p_pricing_version,
      'pricingStatus', v_pricing_status
    ),
    'emailsConfigured', COALESCE(p_emails_configured, false),
    'pricingVersion', p_pricing_version
  );

  ---------------------------------------------------------------------------
  -- Quotation request.
  ---------------------------------------------------------------------------
  INSERT INTO public.quotation_requests (
    reference, customer_id, project_type, pricing_version,
    pricing_snapshot_json, specifications_json, estimate_json, currency,
    base_cost_low, base_cost_high, contingency_amount, vat_amount,
    total_low, total_high, status, created_at, updated_at,
    idempotency_key, idempotency_fingerprint, submission_response_json
  ) VALUES (
    v_reference, v_customer_id, p_project_type, p_pricing_version,
    p_pricing_snapshot, v_specifications, p_estimate, 'KES',
    v_base_low, v_base_high, v_contingency, v_vat,
    v_total, v_total_high, 'New', v_now, v_now,
    p_idempotency_key, p_idempotency_fingerprint, v_response
  )
  RETURNING id INTO v_request_id;

  ---------------------------------------------------------------------------
  -- Services and line items. Full per-service reasons and line-item details
  -- are preserved in estimate_json; details_json carries line-item detail,
  -- high unit rate and note not represented as dedicated columns.
  ---------------------------------------------------------------------------
  FOR v_service IN
    SELECT e.value
    FROM jsonb_array_elements(p_services) WITH ORDINALITY AS e(value, ord)
    ORDER BY e.ord
  LOOP
    v_service_key := v_service->>'key';
    v_service_label := CASE v_service_key
      WHEN 'kitchens' THEN 'Kitchens'
      WHEN 'wardrobes' THEN 'Wardrobes'
      WHEN 'cnc' THEN 'CNC Services'
      WHEN 'furniture' THEN 'Furniture'
      WHEN 'fitouts' THEN 'Interior Fit-outs'
      ELSE v_service_key
    END;
    v_service_subtotal := COALESCE((v_service->>'subtotal')::numeric, 0);
    v_service_subtotal_high := COALESCE((v_service->>'subtotalHigh')::numeric, 0);

    INSERT INTO public.quotation_services (
      request_id, service_key, label, specifications_json, line_items_json,
      subtotal, subtotal_low, subtotal_high, manual_review_required, created_at
    ) VALUES (
      v_request_id, v_service_key, v_service_label,
      v_service->'specifications', v_service->'lineItems',
      v_service_subtotal, v_service_subtotal, v_service_subtotal_high,
      COALESCE((v_service->>'manualReviewRequired')::boolean, false),
      v_now
    );

    FOR v_item IN
      SELECT e.value
      FROM jsonb_array_elements(v_service->'lineItems') WITH ORDINALITY AS e(value, ord)
      ORDER BY e.ord
    LOOP
      IF jsonb_typeof(v_item) <> 'object' THEN
        RAISE EXCEPTION 'INVALID_SERVICES';
      END IF;

      v_line_quantity := NULLIF(v_item->>'quantity', '')::numeric(14,3);
      v_line_unit_rate := NULLIF(v_item->>'unitRate', '')::numeric(14,2);
      v_line_unit_rate_high := NULLIF(v_item->>'unitRateHigh', '')::numeric(14,2);
      v_line_amount_low := COALESCE(NULLIF(v_item->>'amount', '')::numeric(14,2), 0);
      v_line_amount := v_line_amount_low;
      v_line_amount_high := COALESCE(
        NULLIF(v_item->>'amountHigh', '')::numeric(14,2),
        v_line_amount_low
      );
      v_line_details := jsonb_build_object(
        'detail', COALESCE(v_item->>'detail', ''),
        'unitRateHigh', v_line_unit_rate_high,
        'note', COALESCE(v_item->>'note', '')
      );

      INSERT INTO public.quotation_line_items (
        request_id, service_key, item_key, label, quantity, unit,
        unit_rate, amount, amount_low, amount_high, details_json, created_at
      ) VALUES (
        v_request_id, v_service_key, COALESCE(v_item->>'key', ''),
        COALESCE(v_item->>'label', ''), v_line_quantity,
        NULLIF(v_item->>'unit', ''), v_line_unit_rate,
        v_line_amount, v_line_amount_low, v_line_amount_high,
        v_line_details, v_now
      );
    END LOOP;
  END LOOP;

  ---------------------------------------------------------------------------
  -- Atomic attachment claims. Validate references first, then lock and claim
  -- rows in ascending UUID order so concurrent multi-attachment submissions
  -- presenting the same files in opposite orders cannot deadlock. Row locks
  -- serialize against cleanup-uploads: only pending, unattached, non-deleting,
  -- unexpired rows with a matching hashed upload token can be claimed.
  ---------------------------------------------------------------------------
  FOR v_attachment IN
    SELECT e.value
    FROM jsonb_array_elements(p_attachments) WITH ORDINALITY AS e(value, ord)
    ORDER BY e.ord
  LOOP
    IF jsonb_typeof(v_attachment) <> 'object' THEN
      RAISE EXCEPTION 'INVALID_ATTACHMENTS';
    END IF;

    BEGIN
      v_attachment_id := (v_attachment->>'id')::uuid;
    EXCEPTION WHEN invalid_text_representation THEN
      RAISE EXCEPTION 'ATTACHMENT_UNAVAILABLE';
    END;

    v_attachment_token_hash := v_attachment->>'tokenHash';
    IF v_attachment_id IS NULL
       OR v_attachment_token_hash IS NULL
       OR v_attachment_token_hash !~ '^[0-9a-f]{64}$' THEN
      RAISE EXCEPTION 'ATTACHMENT_INVALID';
    END IF;
    IF v_attachment_id = ANY (v_seen_ids) THEN
      RAISE EXCEPTION 'ATTACHMENT_UNAVAILABLE';
    END IF;
    v_seen_ids := array_append(v_seen_ids, v_attachment_id);
    v_attachments_validated := v_attachments_validated || jsonb_build_array(
      jsonb_build_object(
        'id', v_attachment_id::text,
        'tokenHash', v_attachment_token_hash
      )
    );
  END LOOP;

  FOR v_attachment IN
    SELECT e.value
    FROM jsonb_array_elements(v_attachments_validated) WITH ORDINALITY AS e(value, ord)
    ORDER BY (e.value->>'id')::uuid, e.ord
  LOOP
    v_attachment_id := (v_attachment->>'id')::uuid;
    v_attachment_token_hash := v_attachment->>'tokenHash';

    SELECT a.id, a.status, a.request_id, a.upload_token_hash,
           a.expires_at, a.deletion_started_at
      INTO v_attachment_row
    FROM public.quotation_attachments AS a
    WHERE a.id = v_attachment_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'ATTACHMENT_UNAVAILABLE';
    END IF;
    IF v_attachment_row.status <> 'pending'
       OR v_attachment_row.request_id IS NOT NULL
       OR v_attachment_row.deletion_started_at IS NOT NULL THEN
      RAISE EXCEPTION 'ATTACHMENT_UNAVAILABLE';
    END IF;
    IF v_attachment_row.upload_token_hash IS NULL
       OR v_attachment_row.upload_token_hash <> v_attachment_token_hash THEN
      RAISE EXCEPTION 'ATTACHMENT_INVALID';
    END IF;
    IF v_attachment_row.expires_at IS NULL
       OR v_attachment_row.expires_at <= v_now THEN
      RAISE EXCEPTION 'ATTACHMENT_EXPIRED';
    END IF;

    UPDATE public.quotation_attachments
    SET request_id = v_request_id,
        status = 'attached',
        attached_at = v_now
    WHERE id = v_attachment_id
      AND status = 'pending'
      AND request_id IS NULL
      AND deletion_started_at IS NULL
      AND upload_token_hash = v_attachment_token_hash
      AND expires_at > v_now;

    GET DIAGNOSTICS v_claimed_rows = ROW_COUNT;
    IF v_claimed_rows <> 1 THEN
      RAISE EXCEPTION 'ATTACHMENT_UNAVAILABLE';
    END IF;
  END LOOP;

  ---------------------------------------------------------------------------
  -- Customer-submitted status history (changed_by intentionally NULL).
  ---------------------------------------------------------------------------
  INSERT INTO public.quotation_status_history (
    request_id, status, note, changed_by, created_at
  ) VALUES (
    v_request_id, 'New',
    'Quotation request submitted via Project Builder.', NULL, v_now
  );

  ---------------------------------------------------------------------------
  -- Transactional email outbox rows. Delivery happens asynchronously in the
  -- email worker; failures can never roll back or reverse this quotation.
  ---------------------------------------------------------------------------
  INSERT INTO public.email_notifications (
    request_id, kind, recipient, subject, status,
    attempt_count, max_attempts, next_attempt_at, created_at
  ) VALUES
  (
    v_request_id, 'internal', v_internal_recipient,
    format(
      '[Renocon Project Builder] %s — %s — %s',
      v_reference, v_customer_name, v_services_label
    ),
    'pending', 0, 5, v_now, v_now
  ),
  (
    v_request_id, 'customer_ack', v_customer_email,
    format(
      'Your Renocon quotation request %s has been received',
      v_reference
    ),
    'pending', 0, 5, v_now, v_now
  );

  RETURN v_response;
END;
$$;

/* ------------------------------------------------------------------------- */
/* 5. Public non-PII confirmation lookup                                      */
/* ------------------------------------------------------------------------- */

CREATE OR REPLACE FUNCTION public.get_public_quotation_confirmation(
  p_reference text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_reference text;
  v_row record;
  v_services jsonb;
BEGIN
  v_reference := upper(btrim(COALESCE(p_reference, '')));
  IF v_reference !~ '^REN-[0-9]{4}-[0-9]{5}$' THEN
    RETURN NULL;
  END IF;

  SELECT q.reference, q.project_type, q.currency, q.specifications_json,
         q.estimate_json, q.created_at
    INTO v_row
  FROM public.quotation_requests AS q
  WHERE q.reference = v_reference;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'key', s.key,
        'label', CASE s.key
          WHEN 'kitchens' THEN 'Kitchens'
          WHEN 'wardrobes' THEN 'Wardrobes'
          WHEN 'cnc' THEN 'CNC Services'
          WHEN 'furniture' THEN 'Furniture'
          WHEN 'fitouts' THEN 'Interior Fit-outs'
          ELSE s.key
        END
      ) ORDER BY s.ord
    ),
    '[]'::jsonb
  )
  INTO v_services
  FROM (
    SELECT e.value AS key, e.ord
    FROM jsonb_array_elements_text(
      CASE
        WHEN jsonb_typeof(v_row.specifications_json->'services') = 'array'
        THEN v_row.specifications_json->'services'
        ELSE '[]'::jsonb
      END
    ) WITH ORDINALITY AS e(value, ord)
  ) AS s;

  RETURN jsonb_build_object(
    'reference', v_row.reference,
    'createdAt', to_char(
      v_row.created_at AT TIME ZONE 'UTC',
      'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'
    ),
    'projectType', v_row.project_type,
    'projectTypeLabel', CASE v_row.project_type
      WHEN 'residential' THEN 'Residential'
      WHEN 'commercial' THEN 'Commercial'
      ELSE 'Not selected'
    END,
    'services', v_services,
    'location', COALESCE(v_row.specifications_json->'details'->>'location', ''),
    'estimate', jsonb_build_object(
      'currency', COALESCE(v_row.currency, 'KES'),
      'total', COALESCE((v_row.estimate_json->>'total')::numeric, 0),
      'totalHigh', COALESCE((v_row.estimate_json->>'totalHigh')::numeric, 0),
      'hasRange', COALESCE((v_row.estimate_json->>'hasRange')::boolean, false),
      'manualAssessmentRequired', COALESCE(
        (v_row.estimate_json->>'manualAssessmentRequired')::boolean,
        false
      )
    )
  );
END;
$$;

/* ------------------------------------------------------------------------- */
/* 6. Email outbox worker RPCs                                                */
/* ------------------------------------------------------------------------- */

-- Claims a bounded batch of due pending notifications using row locks that
-- skip rows already locked by another worker. Each claim increments attempts
-- and issues a fresh fencing token + bounded lease.
CREATE OR REPLACE FUNCTION public.claim_email_notifications(
  p_limit integer DEFAULT 10,
  p_lease_seconds integer DEFAULT 120
)
RETURNS TABLE (
  notification_id uuid,
  request_id uuid,
  kind text,
  recipient text,
  subject text,
  attempt_count integer,
  max_attempts integer,
  lease_token uuid
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_limit integer;
  v_lease_seconds integer;
BEGIN
  v_limit := GREATEST(1, LEAST(COALESCE(p_limit, 10), 50));
  v_lease_seconds := GREATEST(30, LEAST(COALESCE(p_lease_seconds, 120), 600));

  RETURN QUERY
  WITH candidate AS (
    SELECT n.id
    FROM public.email_notifications AS n
    WHERE n.status = 'pending'
      AND n.next_attempt_at <= pg_catalog.now()
      AND n.attempt_count < n.max_attempts
    ORDER BY n.next_attempt_at ASC, n.created_at ASC, n.id ASC
    FOR UPDATE SKIP LOCKED
    LIMIT v_limit
  ),
  claimed AS (
    UPDATE public.email_notifications AS n
    SET status = 'processing',
        attempt_count = n.attempt_count + 1,
        lease_token = pg_catalog.gen_random_uuid(),
        lease_expires_at = pg_catalog.now() + pg_catalog.make_interval(secs => v_lease_seconds),
        last_attempt_at = pg_catalog.now()
    FROM candidate AS c
    WHERE n.id = c.id
    RETURNING n.id AS notification_id,
              n.request_id,
              n.kind,
              n.recipient,
              n.subject,
              n.attempt_count,
              n.max_attempts,
              n.lease_token
  )
  SELECT c.notification_id,
         c.request_id,
         c.kind,
         c.recipient,
         c.subject,
         c.attempt_count,
         c.max_attempts,
         c.lease_token
  FROM claimed AS c
  ORDER BY c.notification_id;
END;
$$;

-- Extends a live lease only when the caller still owns a non-expired token.
CREATE OR REPLACE FUNCTION public.renew_email_notification_lease(
  p_notification_id uuid,
  p_lease_token uuid,
  p_lease_seconds integer DEFAULT 120
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_lease_seconds integer;
BEGIN
  v_lease_seconds := GREATEST(30, LEAST(COALESCE(p_lease_seconds, 120), 600));

  UPDATE public.email_notifications AS n
  SET lease_expires_at = pg_catalog.now() + pg_catalog.make_interval(secs => v_lease_seconds)
  WHERE n.id = p_notification_id
    AND n.status = 'processing'
    AND n.lease_token = p_lease_token
    AND n.lease_expires_at IS NOT NULL
    AND n.lease_expires_at > pg_catalog.now();

  RETURN FOUND;
END;
$$;

-- Marks a notification sent only when the caller still owns the live lease.
CREATE OR REPLACE FUNCTION public.complete_email_notification(
  p_notification_id uuid,
  p_lease_token uuid,
  p_message_id text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.email_notifications AS n
  SET status = 'sent',
      message_id = NULLIF(btrim(COALESCE(p_message_id, '')), ''),
      error = NULL,
      sent_at = pg_catalog.now(),
      lease_token = NULL,
      lease_expires_at = NULL
  WHERE n.id = p_notification_id
    AND n.status = 'processing'
    AND n.lease_token = p_lease_token
    AND n.lease_expires_at IS NOT NULL
    AND n.lease_expires_at > pg_catalog.now();

  RETURN FOUND;
END;
$$;

-- Records a delivery failure or unconfigured state only when the caller still
-- owns the live lease. Stale workers cannot mutate rows after lease expiry or
-- takeover. Retries use exponential backoff; max_attempts is terminal.
CREATE OR REPLACE FUNCTION public.fail_email_notification(
  p_notification_id uuid,
  p_lease_token uuid,
  p_error text,
  p_terminal boolean DEFAULT false,
  p_final_status text DEFAULT 'failed'
)
RETURNS TABLE (
  outcome text,
  notification_status text,
  attempt_count integer,
  next_attempt_at timestamptz
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_row public.email_notifications%ROWTYPE;
  v_error text;
  v_final_status text;
  v_status text;
  v_backoff_seconds integer;
  v_next_attempt_at timestamptz;
BEGIN
  v_final_status := CASE
    WHEN p_final_status = 'not_configured' THEN 'not_configured'
    ELSE 'failed'
  END;
  v_error := left(btrim(COALESCE(p_error, 'Notification delivery failed.')), 500);

  SELECT n.*
    INTO v_row
  FROM public.email_notifications AS n
  WHERE n.id = p_notification_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT
      'not_found'::text, NULL::text, 0, NULL::timestamptz;
    RETURN;
  END IF;

  IF v_row.status <> 'processing'
     OR v_row.lease_token IS NULL
     OR v_row.lease_token IS DISTINCT FROM p_lease_token
     OR v_row.lease_expires_at IS NULL
     OR v_row.lease_expires_at <= pg_catalog.now() THEN
    RETURN QUERY SELECT
      'stale_lease'::text, v_row.status, v_row.attempt_count, v_row.next_attempt_at;
    RETURN;
  END IF;

  IF v_final_status = 'not_configured' THEN
    v_status := 'not_configured';
    v_next_attempt_at := v_row.next_attempt_at;
  ELSIF COALESCE(p_terminal, false) OR v_row.attempt_count >= v_row.max_attempts THEN
    v_status := 'failed';
    v_next_attempt_at := v_row.next_attempt_at;
  ELSE
    v_status := 'pending';
    v_backoff_seconds := LEAST(
      3600,
      60 * (1 << GREATEST(0, LEAST(v_row.attempt_count - 1, 6)))
    );
    v_next_attempt_at := pg_catalog.now()
      + pg_catalog.make_interval(secs => v_backoff_seconds);
  END IF;

  UPDATE public.email_notifications AS n
  SET status = v_status,
      error = v_error,
      next_attempt_at = v_next_attempt_at,
      lease_token = NULL,
      lease_expires_at = NULL
  WHERE n.id = v_row.id;

  RETURN QUERY SELECT
    CASE v_status
      WHEN 'pending' THEN 'retry'
      ELSE v_status
    END::text,
    v_status::text,
    v_row.attempt_count,
    v_next_attempt_at;
END;
$$;

-- Recovers bounded expired processing leases. Rows with attempts remaining
-- return to pending immediately; exhausted rows become terminal failed.
CREATE OR REPLACE FUNCTION public.recover_expired_email_leases(
  p_limit integer DEFAULT 50
)
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_limit integer;
  v_recovered integer;
BEGIN
  v_limit := GREATEST(1, LEAST(COALESCE(p_limit, 50), 200));

  WITH expired AS (
    SELECT n.id
    FROM public.email_notifications AS n
    WHERE n.status = 'processing'
      AND (
        n.lease_expires_at IS NULL
        OR n.lease_expires_at <= pg_catalog.now()
      )
    ORDER BY n.lease_expires_at ASC NULLS FIRST, n.created_at ASC, n.id ASC
    FOR UPDATE SKIP LOCKED
    LIMIT v_limit
  )
  UPDATE public.email_notifications AS n
  SET status = CASE
        WHEN n.attempt_count >= n.max_attempts THEN 'failed'
        ELSE 'pending'
      END,
      error = CASE
        WHEN n.attempt_count >= n.max_attempts
          THEN 'Email delivery lease expired after maximum attempts.'
        ELSE 'Email delivery lease expired; queued for retry.'
      END,
      next_attempt_at = CASE
        WHEN n.attempt_count >= n.max_attempts THEN n.next_attempt_at
        ELSE pg_catalog.now()
      END,
      lease_token = NULL,
      lease_expires_at = NULL
  FROM expired AS e
  WHERE n.id = e.id;

  GET DIAGNOSTICS v_recovered = ROW_COUNT;
  RETURN v_recovered;
END;
$$;

/* ------------------------------------------------------------------------- */
/* 7. Explicit service_role-only execution grants                             */
/* ------------------------------------------------------------------------- */

REVOKE ALL ON FUNCTION public.check_api_rate_limit(text, text)
  FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_api_rate_limit(text, text)
  TO service_role;

REVOKE ALL ON FUNCTION public.submit_quotation_request(
  uuid, text, text, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, text, jsonb, text, boolean
) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_quotation_request(
  uuid, text, text, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, text, jsonb, text, boolean
) TO service_role;

REVOKE ALL ON FUNCTION public.get_public_quotation_confirmation(text)
  FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_quotation_confirmation(text)
  TO service_role;

REVOKE ALL ON FUNCTION public.claim_email_notifications(integer, integer)
  FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_email_notifications(integer, integer)
  TO service_role;

REVOKE ALL ON FUNCTION public.renew_email_notification_lease(uuid, uuid, integer)
  FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.renew_email_notification_lease(uuid, uuid, integer)
  TO service_role;

REVOKE ALL ON FUNCTION public.complete_email_notification(uuid, uuid, text)
  FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_email_notification(uuid, uuid, text)
  TO service_role;

REVOKE ALL ON FUNCTION public.fail_email_notification(uuid, uuid, text, boolean, text)
  FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fail_email_notification(uuid, uuid, text, boolean, text)
  TO service_role;

REVOKE ALL ON FUNCTION public.recover_expired_email_leases(integer)
  FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.recover_expired_email_leases(integer)
  TO service_role;
