-- Migration: Persistent upload rate limiting for Edge Functions
-- Supabase project: zwqoqtqpfcytnqqnqalt
--
-- This file is for local documentation and future remote execution.
-- DO NOT execute against remote Supabase without review.
--
-- The Edge Function `supabase/functions/uploads/index.ts` calls
-- `public.check_upload_rate_limit(ip_hash)` to enforce a rate limit of
-- 80 requests per 15 minutes per IP hash. This migration creates the
-- supporting table and function.
--
-- Apply remotely via: supabase db push (or equivalent)

-- Table for persistent upload rate limiting.
-- ip_hash is a SHA-256 hex digest of the client IP (never the raw IP).
-- window_start marks the beginning of the current 15-minute window.
-- request_count is the number of requests in the current window.
CREATE TABLE IF NOT EXISTS public.upload_rate_limits (
  ip_hash TEXT PRIMARY KEY,
  request_count INTEGER NOT NULL DEFAULT 1,
  window_start TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_upload_rate_limits_window_start
  ON public.upload_rate_limits (window_start);

-- Enable Row Level Security on the rate limit table.
ALTER TABLE public.upload_rate_limits ENABLE ROW LEVEL SECURITY;

-- Deny all table access to PUBLIC and unauthenticated roles.
REVOKE ALL ON public.upload_rate_limits FROM public;
REVOKE ALL ON public.upload_rate_limits FROM anon;
REVOKE ALL ON public.upload_rate_limits FROM authenticated;

-- Grant only the service_role access to the table.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.upload_rate_limits TO service_role;

-- Atomic rate limit check: inserts or increments the counter for the given
-- IP hash and returns the current count within the 15-minute window.
-- Caller should reject requests when the returned count exceeds 80.
CREATE OR REPLACE FUNCTION public.check_upload_rate_limit(p_ip_hash TEXT)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_count INTEGER;
BEGIN
  INSERT INTO public.upload_rate_limits (ip_hash, request_count, window_start)
  VALUES (p_ip_hash, 1, now())
  ON CONFLICT (ip_hash) DO UPDATE SET
    request_count = CASE
      WHEN public.upload_rate_limits.window_start > now() - interval '15 minutes'
      THEN public.upload_rate_limits.request_count + 1
      ELSE 1
    END,
    window_start = CASE
      WHEN public.upload_rate_limits.window_start > now() - interval '15 minutes'
      THEN public.upload_rate_limits.window_start
      ELSE now()
    END,
    updated_at = now()
  RETURNING request_count INTO v_count;

  RETURN v_count;
END;
$$;

-- Restrict execution to service_role only (Edge Functions use service_role key)
REVOKE ALL ON FUNCTION public.check_upload_rate_limit(TEXT) FROM public, authenticated, anon;
GRANT EXECUTE ON FUNCTION public.check_upload_rate_limit(TEXT) TO service_role;

-- Cleanup function: remove rate-limit records older than 24 hours.
-- Safe to run repeatedly; only removes rows whose window_start is older
-- than the retention period, leaving active windows untouched.
CREATE OR REPLACE FUNCTION public.cleanup_upload_rate_limits()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_deleted INTEGER;
BEGIN
  DELETE FROM public.upload_rate_limits
  WHERE window_start < now() - interval '24 hours';

  GET DIAGNOSTICS v_deleted = ROW_COUNT;

  RETURN v_deleted;
END;
$$;

-- Restrict execution to service_role only
REVOKE ALL ON FUNCTION public.cleanup_upload_rate_limits() FROM public, authenticated, anon;
GRANT EXECUTE ON FUNCTION public.cleanup_upload_rate_limits() TO service_role;
