-- Migration: Add deletion_started_at column to quotation_attachments
-- Supabase project: zwqoqtqpfcytnqqnqalt
--
-- Adds a nullable deletion_started_at timestamp column to track when
-- an attachment deletion was initiated. Used by cleanup-uploads to
-- recover from interrupted deletions.
--
-- Apply remotely via: supabase db push (or equivalent)

ALTER TABLE public.quotation_attachments
ADD COLUMN IF NOT EXISTS deletion_started_at TIMESTAMPTZ NULL;

CREATE INDEX IF NOT EXISTS idx_quotation_attachments_deletion_started_at
  ON public.quotation_attachments (deletion_started_at);
