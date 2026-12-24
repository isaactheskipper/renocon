# Stage 2B — Scheduled quotation email outbox worker

This document describes how to enable the private `email-worker` Edge Function and its
Postgres `pg_cron` + `pg_net` schedule after the Stage 2B migration and Edge Functions have been
reviewed and deployed.

> **Current status: NOT deployed or executed.** This migration has only been applied to an
> ephemeral local PostgreSQL test container. Nothing in this document has been run against the
> remote Supabase project (`zwqoqtqpfcytnqqnqalt`). The remote project has `pg_cron` and `pg_net`
> available as extensions, but neither is installed yet. Do not paste these commands into the
> remote SQL editor or run them from CI until the migration and deployment are approved.

## What the scheduled worker does

`POST https://zwqoqtqpfcytnqqnqalt.supabase.co/functions/v1/email-worker` is a private,
server-to-server endpoint. It has no browser CORS headers, rejects non-`POST` methods, and
requires the dedicated `x-worker-secret` header to match the Edge Function secret
`EMAIL_WORKER_SECRET`. It uses the service-role key inside the Edge runtime only.

On each invocation it:

1. Calls `recover_expired_email_leases(25)` to return abandoned `processing` rows to `pending`
   (or `failed` when attempts are exhausted).
2. Calls `claim_email_notifications(5, 90)` to lease a bounded batch of due rows with fresh
   fencing tokens.
3. If SMTP configuration is incomplete (`MAIL_FROM` or `SMTP_HOST`/`SMTP_URL` missing), marks
   each claimed row `not_configured` with a clear error; no delivery is faked. Quotation rows are
   already committed and are never rolled back or reversed.
4. Otherwise renews each lease, loads the immutable quotation snapshot, renders the shared
   internal/customer templates, sends through `nodemailer` with connection/greeting/socket/send
   timeouts, and calls `complete_email_notification` or `fail_email_notification` with the same
   lease token. Retries use exponential backoff up to `max_attempts` (default 5).

The outbox rows are created inside `submit_quotation_request` in the same transaction as the
quotation. They are inserted as `pending`; until the worker runs while SMTP is unconfigured they
remain `pending`. Verify the worker and scheduler before enabling the frontend cutover flag.

## Prerequisites

1. The Stage 2B migration
   `supabase/migrations/20261224000000_quotation_submission_email_outbox.sql` has been reviewed
   and applied through `supabase db push` (or approved equivalent).
2. The `quotes` and `email-worker` Edge Functions are reviewed and deployed.
3. Edge Function secrets are configured server-side. Required for real delivery:
   - `EMAIL_WORKER_SECRET` — a long random server-only secret.
   - `MAIL_FROM` — From header (for example `Renocon <no-reply@renocon.biz>`).
   - `SMTP_HOST` + optional `SMTP_PORT` (default 587), `SMTP_SECURE` (`true` for implicit TLS,
     and port 465 implies secure) and optional `SMTP_USER`/`SMTP_PASS`, **or** `SMTP_URL`
     (`smtp://...` or `smtps://...`).
   - `QUOTATION_RECIPIENT_EMAIL` — defaults to `info@renocon.biz` if unset.
   - `APP_PUBLIC_URL` — public site URL used in email links.
   `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are supplied by the
   Supabase Edge runtime; never copy the service-role key into the browser or into SQL request
   headers.
4. If real SMTP is not configured, the worker is still safe to schedule: it records truthful
   `not_configured` rows. Do not claim delivery works until a provider-specific test has passed.

## Step 1 — Enable the extensions (NOT executed)

Enable through the Supabase Dashboard → Database → Extensions, or with this SQL in the approved
remote SQL editor. `pg_cron` creates the `cron` schema; `pg_net` creates the `net` schema and is
installed in the `extensions` schema to satisfy Supabase's security advisor.

```sql
-- NOT EXECUTED. Review and run only after approval.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
```

Verify both extensions are installed before scheduling:

```sql
select extname, extversion
from pg_extension
where extname in ('pg_cron', 'pg_net')
order by extname;
```

## Step 2 — Store the scheduler values in Supabase Vault (NOT executed)

These values are read at cron execution time. Keep the worker secret and SMTP credentials out of
committed files, browser bundles and logs. Use the public anon/publishable key for `apikey`; never
use the service-role key as the scheduler `apikey`.

```sql
-- NOT EXECUTED. Replace placeholders with real values in the approved secret workflow.
select vault.create_secret(
  'https://zwqoqtqpfcytnqqnqalt.supabase.co',
  'renocon_project_url',
  'Supabase project URL for the scheduled email worker'
);
select vault.create_secret(
  'YOUR_PUBLIC_ANON_OR_PUBLISHABLE_KEY',
  'renocon_anon_key',
  'Public anon key sent in the apikey header'
);
select vault.create_secret(
  'A_LONG_RANDOM_SERVER_ONLY_SECRET',
  'renocon_email_worker_secret',
  'Must match the EMAIL_WORKER_SECRET Edge Function secret'
);
```

`vault.create_secret` fails if a secret with the same name already exists; use the rotation
procedure below instead of re-running the inserts.

## Step 3 — Schedule the worker with `pg_cron` + `pg_net` (NOT executed)

The verified `pg_cron` overload in the target project is the three-argument named form
`cron.schedule(job_name, schedule, command)`. There is no four-argument active-boolean overload;
use `cron.unschedule` / `cron.alter_job` for management. `net.http_post` accepts
`timeout_milliseconds`; `55000` leaves the Edge Function time to return before `pg_net` cancels
the request. The job runs every minute, which is `pg_cron`'s normal minimum scheduling
granularity.

```sql
-- NOT EXECUTED. Run only after extensions, Vault secrets, migration and functions are ready.
select cron.schedule(
  'renocon-email-worker-every-minute',
  '* * * * *',
  $job$
  select net.http_post(
    url := (
      select decrypted_secret
      from vault.decrypted_secrets
      where name = 'renocon_project_url'
    ) || '/functions/v1/email-worker',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'apikey', (
        select decrypted_secret
        from vault.decrypted_secrets
        where name = 'renocon_anon_key'
      ),
      'x-worker-secret', (
        select decrypted_secret
        from vault.decrypted_secrets
        where name = 'renocon_email_worker_secret'
      )
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000
  ) as request_id;
  $job$
);
```

Security notes:

- The worker secret appears only in the Vault-resolved `x-worker-secret` header and in Edge
  Function secrets. It never appears in the browser bundle or quotation payloads.
- `pg_net` stores the decrypted request headers in `net.http_request_queue` until the request is
  sent and removes them afterwards. Restrict database login access and monitor/empty the queue
  during rotation; do not grant `anon`/`authenticated` direct database login access.
- The Edge Function is configured with `verify_jwt = false` in `supabase/config.toml` so browser
  `apikey` headers work for `quotes`; the worker itself is protected by `EMAIL_WORKER_SECRET`.
  Do not expose the worker URL as a public form action or call it from the browser.

## Preflight and verification (NOT executed)

Use the remote SQL editor with an approved read-only/operator role after deployment, or run the
service-role worker call from a secure server terminal.

```sql
-- Confirm the migration functions and their posture.
select
  p.oid::regprocedure as signature,
  p.prosecdef as security_definer,
  p.proconfig as config
from pg_proc p
where p.pronamespace = 'public'::regnamespace
  and p.proname in (
    'check_api_rate_limit',
    'submit_quotation_request',
    'get_public_quotation_confirmation',
    'claim_email_notifications',
    'renew_email_notification_lease',
    'complete_email_notification',
    'fail_email_notification',
    'recover_expired_email_leases'
  )
order by signature;

-- Confirm the job is registered with the expected schedule.
select jobid, jobname, schedule, active
from cron.job
where jobname = 'renocon-email-worker-every-minute';

-- Confirm outbox state before and after a run.
select status, count(*) as rows
from public.email_notifications
group by status
order by status;
```

Manual worker call (safe server-side preflight; never paste the secret into shared logs):

```bash
curl -sS -o /tmp/worker-response.json -w '%{http_code}\n' \
  -X POST "$SUPABASE_URL/functions/v1/email-worker" \
  -H "apikey: $SUPABASE_ANON_KEY" \
  -H "x-worker-secret: $EMAIL_WORKER_SECRET" \
  -H "Content-Type: application/json" \
  -d '{}'
```

Expected results: `401` with a wrong/missing secret, `405` for non-POST, and `200` with a JSON
summary for an authorized call. With SMTP unconfigured, claimed rows become `not_configured`; no
row should become `sent`. With SMTP configured and a test recipient, confirm one internal row to
the configured recipient and one `customer_ack` row to the supplied customer email, then inspect
`status`, `message_id`, `attempt_count`, `error` and `sent_at`.

To trigger `pg_net` manually from SQL, call the same `net.http_post(...)` expression with the
Vault lookups and inspect the resulting request id in `net._http_response`.

## Monitoring queries

```sql
-- Recent cron runs.
select runid, jobid, status, return_message, start_time, end_time
from cron.job_run_details
order by start_time desc
limit 20;

-- Recent pg_net responses (trim response body before sharing).
select id, status_code, timed_out, error_msg, created
from net._http_response
order by created desc
limit 20;

-- Outbox health: pending/retry backlog, processing leases and failures.
select
  status,
  count(*) as rows,
  min(next_attempt_at) as oldest_next_attempt,
  max(attempt_count) as max_attempts_recorded
from public.email_notifications
group by status
order by status;

select count(*) as expired_processing_leases
from public.email_notifications
where status = 'processing'
  and (lease_expires_at is null or lease_expires_at <= now());

-- Inspect stuck rows without logging customer PII into shared channels.
select id, kind, status, attempt_count, max_attempts, next_attempt_at,
       lease_expires_at, last_attempt_at, left(coalesce(error, ''), 200) as error_preview
from public.email_notifications
where status in ('pending', 'processing', 'failed', 'not_configured')
order by next_attempt_at asc
limit 50;
```

Investigate `net._http_response` for non-2xx statuses or `timed_out = true`, and check Edge
Function logs for `[email-worker]` messages. The worker logs sanitized errors only (email
addresses, URL credentials and token-shaped strings are redacted) and never logs secrets, raw
upload tokens or full payloads.

## Rotation and rollback

### Rotate `EMAIL_WORKER_SECRET`

1. Generate a new high-entropy secret, for example `openssl rand -hex 32`.
2. Update the Edge secret with `supabase secrets set EMAIL_WORKER_SECRET=...` (do not commit it).
3. Update the Vault secret used by the cron job:

```sql
-- NOT EXECUTED. Replace NEW_SECRET with the value set in step 2.
select vault.update_secret(
  (select id from vault.secrets where name = 'renocon_email_worker_secret'),
  'NEW_SECRET',
  'renocon_email_worker_secret',
  'Must match the EMAIL_WORKER_SECRET Edge Function secret'
);
```

During the short interval where Edge and Vault values differ, cron invocations receive `401`;
no notification is lost because claims/leases recover on later runs. Monitor
`cron.job_run_details` and `net._http_response`, then confirm a `200` response. Roll back by
setting both values back to the previous secret, or unschedule the job until both match.

### Rotate SMTP credentials or change sender settings

Update the Edge Function secrets (`SMTP_URL`/`SMTP_HOST`/`SMTP_PORT`/`SMTP_SECURE`/`SMTP_USER`/
`SMTP_PASS`/`MAIL_FROM`/`QUOTATION_RECIPIENT_EMAIL`/`APP_PUBLIC_URL`) through the Supabase
Dashboard or `supabase secrets set`; the worker resolves them at invocation time. If a transient
window fails sends, the worker records bounded retries with backoff. Never place SMTP credentials
in `VITE_*` variables or the Pages build. To disable delivery, unset/remove required SMTP
settings; the worker truthfully records future claimed rows as `not_configured`.

### Rotate the public anon/publishable key

Update the Vault `renocon_anon_key` secret (and the frontend `VITE_SUPABASE_ANON_KEY` GitHub Pages
variable), then rebuild/redeploy Pages if the public key changed. The worker uses the service-role
key internally, so no service-role key rotation belongs in this header.

### Pause or remove the schedule

```sql
-- NOT EXECUTED.
select cron.unschedule('renocon-email-worker-every-minute');
```

To change the schedule without removing the job, use `cron.alter_job(job_id, schedule, ...)`
after finding the job id in `cron.job`. Removing the schedule stops delivery but does not delete
outbox rows; pending rows remain for a later worker run.

## Related deployment commands (NOT executed from this workspace)

```bash
# After approval only. This workspace did not run these commands.
supabase login
# Optional: supabase link --project-ref zwqoqtqpfcytnqqnqalt
# This workspace's Supabase CLI 3.8.0 requires --remote for hosted targets.
supabase db push --dry-run --remote=zwqoqtqpfcytnqqnqalt
supabase db push --remote=zwqoqtqpfcytnqqnqalt
supabase secrets set --remote=zwqoqtqpfcytnqqnqalt \
  EMAIL_WORKER_SECRET='REPLACE_ME' \
  MAIL_FROM='Renocon <no-reply@renocon.biz>' \
  SMTP_HOST='REPLACE_ME' \
  SMTP_PORT=587 \
  SMTP_SECURE=false \
  SMTP_USER='REPLACE_ME' \
  SMTP_PASS='REPLACE_ME' \
  QUOTATION_RECIPIENT_EMAIL='info@renocon.biz' \
  APP_PUBLIC_URL='https://isaactheskipper.github.io/renocon'
# Or use SMTP_URL='smtps://user:pass@host:465' instead of SMTP_HOST/PORT/USER/PASS.
supabase functions deploy quotes --remote=zwqoqtqpfcytnqqnqalt
supabase functions deploy email-worker --remote=zwqoqtqpfcytnqqnqalt
```

Enable the frontend `VITE_SUPABASE_QUOTES_ENABLED=true` Pages variable only after the admin read
path, `quotes`, `email-worker`, SMTP/`not_configured` behavior and the scheduler above have been
verified; until then the build-time flag remains disabled and the existing Node route is the
default.

## Live integration still unverified

No remote SQL, Edge Function deployment, SMTP delivery, `pg_cron` job execution or `pg_net`
request has been executed. Local Docker PostgreSQL integration confirmed the SQL RPC behavior
(idempotency, reference exhaustion, attachment races, rate limits, lease/fencing/retry/
`not_configured`/recovery, confirmation PII minimization) against a local schema approximation.
Live Supabase auth/RLS, gateway behavior, scheduler delivery, SMTP provider acceptance and
production monitoring remain to be verified after approved deployment.
