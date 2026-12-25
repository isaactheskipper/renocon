-- Atomic, administrator-only operations for the Renocon dashboard.
-- All authorization is checked against the authenticated Supabase user.

CREATE OR REPLACE FUNCTION public.admin_update_quotation_status(
  p_request_id uuid,
  p_status text,
  p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_reference text;
  v_note text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'ADMIN_REQUIRED';
  END IF;

  IF p_status NOT IN (
    'New',
    'Under Review',
    'Awaiting More Information',
    'Quotation Prepared',
    'Sent to Customer',
    'Accepted',
    'Declined',
    'Closed'
  ) THEN
    RAISE EXCEPTION 'INVALID_STATUS';
  END IF;

  v_note := left(trim(COALESCE(p_note, '')), 1000);

  UPDATE public.quotation_requests
  SET status = p_status,
      updated_at = now()
  WHERE id = p_request_id
  RETURNING reference INTO v_reference;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'QUOTATION_NOT_FOUND';
  END IF;

  INSERT INTO public.quotation_status_history (
    request_id,
    status,
    note,
    changed_by,
    created_at
  )
  VALUES (
    p_request_id,
    p_status,
    NULLIF(v_note, ''),
    auth.uid(),
    now()
  );

  RETURN jsonb_build_object(
    'ok', true,
    'reference', v_reference,
    'status', p_status
  );
END;
$$;


CREATE OR REPLACE FUNCTION public.admin_save_pricing_config(
  p_config jsonb,
  p_label text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_id uuid;
  v_version text;
  v_status text;
  v_label text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'ADMIN_REQUIRED';
  END IF;

  IF p_config IS NULL OR jsonb_typeof(p_config) <> 'object' THEN
    RAISE EXCEPTION 'INVALID_PRICING_CONFIG';
  END IF;

  v_version := NULLIF(trim(p_config->>'version'), '');
  v_status := COALESCE(NULLIF(trim(p_config->>'status'), ''), 'UNAPPROVED');
  v_label := left(trim(COALESCE(p_label, '')), 160);

  IF v_version IS NULL OR v_label = '' THEN
    RAISE EXCEPTION 'INVALID_PRICING_CONFIG';
  END IF;

  UPDATE public.pricing_configs
  SET is_active = false
  WHERE is_active = true;

  INSERT INTO public.pricing_configs (
    version,
    label,
    status,
    config_json,
    source,
    created_by,
    is_active
  )
  VALUES (
    v_version,
    v_label,
    v_status,
    p_config,
    'admin',
    auth.uid(),
    true
  )
  RETURNING id INTO v_id;

  RETURN jsonb_build_object(
    'id', v_id,
    'active', p_config
  );
END;
$$;


CREATE OR REPLACE FUNCTION public.admin_activate_pricing_config(
  p_config_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_config jsonb;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'ADMIN_REQUIRED';
  END IF;

  UPDATE public.pricing_configs
  SET is_active = false
  WHERE is_active = true;

  UPDATE public.pricing_configs
  SET is_active = true
  WHERE id = p_config_id
  RETURNING config_json INTO v_config;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PRICING_CONFIG_NOT_FOUND';
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'active', v_config
  );
END;
$$;


REVOKE ALL ON FUNCTION public.admin_update_quotation_status(uuid, text, text)
  FROM PUBLIC, anon;

REVOKE ALL ON FUNCTION public.admin_save_pricing_config(jsonb, text)
  FROM PUBLIC, anon;

REVOKE ALL ON FUNCTION public.admin_activate_pricing_config(uuid)
  FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.admin_update_quotation_status(uuid, text, text)
  TO authenticated;

GRANT EXECUTE ON FUNCTION public.admin_save_pricing_config(jsonb, text)
  TO authenticated;

GRANT EXECUTE ON FUNCTION public.admin_activate_pricing_config(uuid)
  TO authenticated;
