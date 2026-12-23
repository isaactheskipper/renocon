# Renocon Project Builder & Indicative Quote Calculator

The Project Builder is a five-stage wizard at `/builder` that lets a visitor describe a project,
configure one or more Renocon services, see a live indicative estimate, attach images or PDF
drawings and request a formal quotation. Requests are stored in a local SQLite database and reviewed
in a protected admin dashboard at `/admin`. A public, non-PII confirmation page lives at
`/quote?ref=REN-YYYY-00001`.

> **Pricing status: UNAPPROVED.** Every rate in `shared/pricing-config.js` is a provisional
> internal assumption, not a confirmed Renocon price. The quote request flow works end to end, but
> the pricing configuration must be reviewed and confirmed by Renocon before public use.

## Architecture

```
shared/                       Pure modules shared by browser and server (no Node/DOM APIs)
  builder-schema.js           Project types, services, options, limits, initial state, statuses
  builder-validation.js       Field-level validation used by the server and the wizard
  builder-summary.js          Human-readable specification rows for review, admin and emails
  pricing-config.js           Versioned pricing configuration (UNAPPROVED provisional rates)
  pricing-engine.js           Deterministic estimate calculation + KES formatting

server/                       Express 5 backend (ESM)
  index.mjs                   API routes, security headers, rate limits, origin guard, static dist/
  db.mjs                      node:sqlite database, schema, migrations, private data directory
  auth.mjs                    scrypt password hashing, admin sessions, bootstrap from env
  uploads.mjs                 Multer memory storage, magic-byte checks, private file storage
  email.mjs                   nodemailer notifications + truthful delivery status recording
  helpers.mjs                 Validation, reference generation, snapshot helpers

scripts/create-admin.mjs      Create an admin user (no default credentials are ever created)

src/pages/
  BuilderPage.jsx             5-step wizard, draft persistence, live estimate, submission
  QuotePage.jsx               Confirmation page (sessionStorage payload or public lookup)
  AdminPage.jsx               Login, request list/search/filter, detail, status, pricing editor
src/components/builder/       Step components, per-service configurators, uploader, preview panel
src/lib/builderApi.js         API client, XHR upload progress, sessionStorage draft/confirmation
src/data/builder.js           Builder image mapping, swatches, upload accept rules
src/styles/builder.css        Editorial split-screen wizard, quotation page, mobile estimate bar
src/styles/admin.css          Protected dashboard styling

tests/
  pricing-engine.test.mjs     Pricing rules and edge cases (node:test)
  api.test.mjs                API integration: uploads, auth, submissions, admin, pricing versions
```

The browser and server call the same pure `shared/pricing-engine.js`. The browser estimate is a
convenience preview; the server recalculates every estimate and every submission from validated
specifications and the active pricing configuration. Totals supplied by the client are ignored.

## Routes

| Route | Purpose |
| --- | --- |
| `GET /builder` | Five-step wizard |
| `GET /quote?ref=REN-YYYY-00001` | Confirmation page |
| `GET /admin` | Protected admin dashboard |
| `GET /api/health` | Health check |
| `GET /api/builder/config` | Active public pricing, limits, upload types, email-configured flag |
| `POST /api/builder/estimate` | Server-side indicative estimate |
| `POST /api/builder/uploads` | Upload one image/PDF (multipart `file`) |
| `DELETE /api/builder/uploads/:id` | Delete a pending upload (requires `X-Upload-Token`) |
| `POST /api/builder/quotes` | Submit quotation request (transactional) |
| `GET /api/builder/quotes/:reference` | Public confirmation summary (no customer PII) |
| `POST /api/admin/login` / `POST /api/admin/logout` | Admin session management |
| `GET /api/admin/me` | Current admin session |
| `GET /api/admin/quotes` | List requests (`search`, `status`, `page`) |
| `GET /api/admin/quotes/:id` | Full request detail, specs, estimate, attachments, history, notifications |
| `PATCH /api/admin/quotes/:id/status` | Update status with optional note (appends history) |
| `GET /api/admin/attachments/:id` | Authenticated download of a private attachment |
| `GET /api/admin/pricing` | Active configuration and version history |
| `POST /api/admin/pricing` | Save a new pricing version and activate it |
| `POST /api/admin/pricing/:id/activate` | Re-activate an earlier pricing version |

Frontend routes are single-segment paths (`/builder`, `/admin`, `/quote`) because the production
bundle uses the portable relative base `./`; multi-segment paths would resolve assets under the
wrong directory. Express serves `dist/` with a fallback to `index.html` for these routes in
production. In development, Vite proxies `/api` to `http://localhost:8787`
(`VITE_API_PROXY` overrides the target).

## Pricing engine

`shared/pricing-config.js` holds the active rate table, while the engine in
`shared/pricing-engine.js` is pure and deterministic. The current seeded version is
`2026.1-provisional`, status `UNAPPROVED`.

Rules:

- **Currency:** KES, whole shillings, `KES 1,234` formatting.
- **Kitchens:** linear-metre rates for base, wall and tall cabinets; area rates for granite or
  quartz worktops; per-unit drawer charge. Simple measurements price cabinetry at the base rate only
  and return a range up to the highest configured cabinet rate, flagged for assessment.
  "Renocon to measure" returns no automated total and is referred to manual assessment.
- **Wardrobes:** area rate by material (melamine, painted MDF, textured PVC, veneer). Mirror doors
  are a single additional per-m² line, never charged twice. Advanced mode sums sections.
- **CNC Services:** cutting priced per sheet by material (MDF, ACP, PVC foam) plus one engraving
  setup charge. Complex 3D carving and decorative pattern work are unquoted manual items.
- **Furniture:** indicative starting price × quantity only. No material, dimension or complexity
  multipliers are applied. Every furniture price carries a review note that it is a starting
  price; custom/other furniture is manual assessment only.
- **Interior Fit-outs:** commercial rates per m² by finish level (essential/standard/premium)
  only. Residential rates are deliberately `null`: commercial rates are never applied to
  residential fit-outs and those requests are referred for manual assessment.
- **Contingency:** applied only when specifications are incomplete (e.g. simple kitchen
  measurements or missing furniture dimensions), at most once on the combined base, capped at 10%.
  It is never stacked or compounded. Complete specifications get no contingency.
- **VAT:** configurable, disabled by default (16% assumed). When enabled it is applied to the
  post-contingency subtotal only.
- **Manual assessment:** if no line item can be priced, the estimate shows "Manual assessment
  required", total 0, and is flagged for manual review with reasons. Unquoted items and review
  notes are listed transparently.
- **Snapshots:** each submission stores the estimate JSON, the complete pricing configuration
  snapshot used and the version identifier. Later rate changes never alter historical requests.
- **Validation:** configuration validation enforces contingency ≤ 10%, VAT 0–100%, numeric rates,
  required fields and KES currency. New versions must have a unique identifier. Duplicate version
  identifiers are rejected with `409`.

All rates in the seeded configuration are **provisional assumptions requiring Renocon
confirmation**:

| Service | Provisional assumption |
| --- | --- |
| Kitchens | Base 35,000; wall 27,000; tall 60,000 per lm; granite 24,000 / quartz 33,000 per m²; drawer unit 11,500 |
| Wardrobes | Melamine 29,000; painted MDF 32,000; textured PVC 37,000; veneer 39,000 per m²; mirror doors +9,000 per m² |
| CNC | MDF 3,500 / ACP 1,800 / PVC foam 1,800 per sheet; engraving setup 2,500 once |
| Furniture | Starting prices 35,000–90,000 (desk 35,000; TV unit 55,000; 6-seater dining 65,000; bed frame 55,000; sofa set 90,000; storage 35,000) |
| Fit-outs | Commercial only: essential 12,000; standard 20,000; premium 32,000 per m². Residential: no rate |
| Contingency | Max 10%, incomplete specs only, single application on combined base |
| VAT | 16%, disabled |

## Database

SQLite via Node 22's built-in `node:sqlite` (no external database service). Default location:
`data/renocon.sqlite`, with private uploads under `data/uploads/` (directory `0700`, files `0600`,
outside the public web root). `data/` is gitignored.

Tables created automatically on first start:

- `pricing_configs` — versioned configurations, `is_active` flag, snapshot JSON, label, author.
  The seeded `2026.1-provisional` version is inserted when the table is empty.
- `customers` — submitted contact details.
- `quotation_requests` — unique reference (`REN-YYYY-00001`), status, project type, details,
  estimate JSON/totals, pricing version/snapshot, manual-review flags and reasons, timestamps.
- `quotation_services` — per-service specifications JSON, line items, unquoted/incomplete reasons,
  subtotal and manual flag.
- `quotation_line_items` — normalised estimate rows (featured amount, unit rate, detail, note).
- `quotation_attachments` — pending/attached/removed status, id + token linking, original and
  randomised stored names, size, type, request link.
- `quotation_status_history` — append-only status changes with note and actor.
- `reference_sequences` — per-year sequence used inside the submit transaction for unique
  references (safe under concurrency).
- `admin_users` / `admin_sessions` — scrypt password hashes and hashed session tokens with expiry.
- `email_notifications` — one row per internal/customer notification with truthful status
  (`sent`, `failed`, `not_configured`), provider message id or error.

Submission is transactional: the request, services, line items, status history, attachment links
and email records are committed together; an invalid or already-attached upload aborts the whole
submission. Failed submissions persist nothing.

## Environment variables

Copy `.env.example` to `.env` or export variables in the shell. Never prefix server secrets with
`VITE_` (those are bundled into the browser).

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `8787` | Express server port |
| `HOST` | `0.0.0.0` | Bind address (use `127.0.0.1` for local-only) |
| `DATA_DIR` | `data` | SQLite database and private uploads directory |
| `APP_PUBLIC_URL` | `http://localhost:5173` | Public URL used in notification emails and origin guard |
| `ADMIN_BOOTSTRAP_EMAIL` | — | Creates the first admin when no admin users exist |
| `ADMIN_BOOTSTRAP_PASSWORD` | — | Bootstrap password (minimum 12 characters) |
| `ADMIN_BOOTSTRAP_NAME` | `Administrator` | Bootstrap display name |
| `MAX_FILES` | `8` | Maximum attachments per request |
| `MAX_FILE_SIZE_MB` | `10` | Maximum size per attachment (MB) |
| `SMTP_URL` | — | Alternative to individual SMTP settings, e.g. `smtps://user:pass@host:465` |
| `SMTP_HOST` | — | SMTP hostname |
| `SMTP_PORT` | `587` | SMTP port (`465` implies secure) |
| `SMTP_SECURE` | `false` | `true` for implicit TLS |
| `SMTP_USER` / `SMTP_PASS` | — | SMTP credentials |
| `MAIL_FROM` | — | From header for notifications (required for configured mail) |
| `QUOTATION_RECIPIENT_EMAIL` | `info@renocon.biz` | Internal recipient for new requests |
| `COOKIE_SECURE` | `false` | Set `true` when serving over HTTPS |

`VITE_API_PROXY` (default `http://localhost:8787`) can override the Vite dev proxy target.

## Email setup

Email is sent through `nodemailer` only when required SMTP settings are present. When SMTP is not
configured, nothing pretends to send: every request stores two `email_notifications` rows
(`internal` and `customer_ack`) with status `not_configured`, and the admin detail view and API
report that status truthfully. When SMTP is configured, both notifications are attempted; `sent`
requires a provider-accepted message, otherwise `failed` with the error is recorded. The API never
blocks submission on email failure.

Required for delivery: `MAIL_FROM`, `SMTP_HOST` (or `SMTP_URL`), plus credentials if your provider
requires them. Test with your provider's sandbox or a test mailbox before relying on delivery.

## Admin setup

No default credentials exist and none are hardcoded. Choose one:

1. **Bootstrap via environment:** set `ADMIN_BOOTSTRAP_EMAIL`, `ADMIN_BOOTSTRAP_PASSWORD`
   (≥ 12 characters) and optionally `ADMIN_BOOTSTRAP_NAME` before starting the server. When the
   `admin_users` table is empty the first admin is created automatically. Remove the password from
   the environment afterwards.
2. **Script:** `node scripts/create-admin.mjs <email> <password> [name]` (or `npm run admin:create -- ...`).

Admin sessions use an `HttpOnly`, `SameSite=Strict`, `Path=/api/admin` cookie (`Secure` when
`COOKIE_SECURE=true`), hashed tokens stored server-side, expiry and logout revocation. Passwords
are hashed with scrypt and a per-user salt. Attachments are stored privately and are only readable
through authenticated admin download.

## Running locally

```bash
# 1. Install dependencies (express, multer, nodemailer added)
npm install

# 2. Start the API + private storage (terminal 1)
PORT=8787 DATA_DIR=data APP_PUBLIC_URL=http://localhost:5173 \
ADMIN_BOOTSTRAP_EMAIL=you@example.com ADMIN_BOOTSTRAP_PASSWORD='a-strong-password' \
npm run server

# 3. Start Vite with /api proxy (terminal 2)
npm run dev   # http://localhost:5173/builder, /admin
```

Production-style local run (Express serves the built bundle):

```bash
npm run build
PORT=8787 DATA_DIR=data npm run server   # http://localhost:8787/builder
```

Note: `npm run preview` / plain static hosting can serve the SPA shell, but API calls, uploads,
submissions and `/admin` require the Express server.

## Tests and QA

```bash
npm run test:builder          # node --test tests/*.test.mjs (26 tests)
npm run build
```

- `tests/pricing-engine.test.mjs` covers provisional defaults, config validation, no double
  charging (mirror doors), range estimates, single 10% contingency, VAT ordering, manual
  assessment, residential fit-out isolation, multi-service aggregation and unknown/disabled
  services.
- `tests/api.test.mjs` starts the Express app against a temporary data directory and verifies
  config/privacy, upload magic-byte validation, token-protected delete, private permissions,
  server-authoritative submission, unique references under concurrency, snapshot preservation,
  `not_configured` email recording, public confirmation non-PII, admin auth/cookie protections,
  search/filter/status/history, authenticated attachment download, pricing versioning and origin
  guard.

Browser QA was run with Playwright against the Express-served production build at 1440×900,
1024×768, 834×1112, 430×932, 393×852 and 375×667, covering the main-navbar Project Builder link
and mobile menu, the full five-service journey, two-column mobile project/service/config grids,
coordinated border radii, service preview photo switching, the reassuring manual-assessment
state, uploads (including remove/re-upload), draft persistence across reload, back/edit
navigation, submission, confirmation reload and direct URL, admin
login/list/search/filter/detail/download/status/pricing, reduced motion, existing page regressions
and horizontal-overflow checks. Screenshots are saved in `screenshots/builder/` and
`screenshots/builder-polish/` (gitignored). The only console output in the builder flow is the
expected 401 from the admin sign-in check and the deliberate wrong-password test.

## Provisional assumptions requiring Renocon confirmation

1. **All rates and starting prices** in `shared/pricing-config.js` are provisional mid-market
   assumptions, not Renocon quotes. They are marked `UNAPPROVED` throughout the UI and admin.
2. **Residential interior fit-outs** currently always require manual assessment because no
   residential rate has been supplied. Confirm whether a residential model should exist.
3. **VAT** is provisionally assumed at 16% but disabled until Renocon confirms its tax
   registration and the applicable treatment (including whether indicative estimates should show
   VAT at all).
4. **Contingency** of up to 10% on incomplete specifications is an assumption; confirm the policy
   and wording.
5. **Furniture** is priced from starting prices with no multipliers; confirm starting prices and
   whether material/size adjusters are needed.
6. **Simple kitchen measurements** return a cabinet allowance range between base and tall rates
   and are flagged; confirm the range logic.
7. **Unquoted items** (special storage, open shelving, extractor/plumbing/electrical works,
   internal drawers/shoe racks, complex 3D carving, decorative patterns, custom furniture,
   residential fit-outs, site measure) are listed for manual quotation rather than auto-priced.
   Confirm the list.
8. **Notification recipients** default to `info@renocon.biz` (published contact). Confirm the
   internal recipient and whether a customer acknowledgement should be sent from a specific
   address/domain.
9. **Upload limits** (8 files, 10 MB each; JPG/PNG/WebP/PDF) and the 16% VAT default are env- or
   config-editable; confirm operational limits.
10. **Reference format** `REN-YYYY-00001` uses the UTC year. Confirm if a local-timezone year or a
    different prefix is preferred.
11. **Deployment**: the builder needs a Node host with persistent storage (SQLite + private
    uploads) and HTTPS (`COOKIE_SECURE=true`). The current GitHub Pages demo is static and cannot
    run the backend.

## Known limitations

- SQLite and uploads live on local disk; a multi-instance deployment would need shared storage
  or a migration to a managed database/object store.
- Rate limiting and session storage are in-process/in-SQLite; a reverse proxy or shared store
  should be used for production-scale protection.
- Email delivery depends on real SMTP credentials; without them notifications are recorded as
  `not_configured` and no email is sent.
- Playwright QA was run in headless Chromium; Safari and Firefox were not available in this
  environment.
- `node:sqlite` prints an experimental-feature warning on Node 22; it is harmless.
