# Renocon Ltd — Homepage & About Page Redesign Concept

A private, local-only redesign concept for **Renocon Ltd** (Nairobi): bespoke interiors, joinery,
furniture and architectural fit-outs.

> **Status:** private concept, not an official website. Not affiliated with or authorised by
> Renocon Ltd. The static marketing pages are hosted only as a `noindex, nofollow` preview on
> GitHub Pages. The contact CTA opens the visitor's email client addressed to `info@renocon.biz`.
> The Project Builder (`/builder`) uses a deployed Supabase backend for customer quotations,
> private uploads, pricing configuration and email notifications when its build-time feature flag
> is enabled. The protected admin dashboard still uses the legacy Node/SQLite backend and is not
> hosted on GitHub Pages. Pricing remains **UNAPPROVED provisional**.

The site is implemented as:

- **Homepage (`/`)** — one continuous, editorial composition of eight sections (unchanged from the
  approved homepage design).
- **About page (`/about`)** — five sections in the approved reference order: About Renocon, Our
  Story, What Defines Our Work, Our Capabilities and a closing statement, followed by the shared
  enquiry / footer composition.
- **Project Builder (`/builder`)** — a five-stage project configurator and indicative quote
  calculator (Residential/Commercial → service selection → per-service configuration → details and
  uploads → review and formal quotation request), with a live estimate, a confirmation page at
  `/quote?ref=…` and a protected admin dashboard at `/admin`. See
  [`docs/PROJECT_BUILDER.md`](docs/PROJECT_BUILDER.md) for the architecture, pricing rules,
  provisional assumptions, environment variables, email/admin setup and tests.

Both use authentic Renocon photography from `~/renocon-assets-pass2`, the original Renocon logo
artwork and self-hosted open-source fonts.

## Stack

- **Vite 8** + **React 19** (JavaScript / JSX — no TypeScript)
- Plain, hand-written CSS in separate files per section (`src/styles/`)
- Vanilla `IntersectionObserver` scroll reveals and CSS transitions (no animation libraries)
- Runtime dependencies: `react`, `react-dom` (static site) plus `express`, `multer`, `nodemailer`
  (Project Builder backend)
- Legacy admin persistence: Node 22 built-in `node:sqlite` (`data/renocon.sqlite`)
- Customer quotation persistence: Supabase PostgreSQL and private Storage, accessed through
  deployed Edge Functions (`quotes`, `uploads`, `pricing-config`, `email-worker`)
- Email notifications: Supabase outbox and manually triggered `email-worker`; automated scheduling
  is not configured yet
- Dev dependencies: `vite`, `@vitejs/plugin-react`

## Run locally

```bash
npm install
npm run dev        # http://localhost:5173  (strict port; proxies /api to :8787)
npm run build      # production bundle in dist/
npm run preview    # http://localhost:4173  (strict port, serves dist/; static only, no API)

# Project Builder backend (separate terminal; required for /builder, /admin, /quote)
npm run server     # http://localhost:8787 (API + dist/ when built)
npm run test:builder
node scripts/create-admin.mjs <email> <password> [name]
```

See [`docs/PROJECT_BUILDER.md`](docs/PROJECT_BUILDER.md) for environment variables, admin and
email setup, pricing rules and provisional assumptions. Without SMTP configuration, requests are
still stored and email attempts are truthfully recorded as `not_configured`.

The Supabase quotation path is selected when the build-time flag
`VITE_SUPABASE_QUOTES_ENABLED` is exactly `true`. The legacy Node `/api/builder/quotes` route
remains the default when the flag is disabled. The Supabase migration and Edge Functions are
deployed and email delivery has been tested. The admin dashboard still uses the legacy Node/SQLite
API, so Supabase submissions are not visible there yet. Automated email-worker scheduling remains
unconfigured. See [`docs/STAGE2B_SCHEDULED_EMAIL.md`](docs/STAGE2B_SCHEDULED_EMAIL.md) for
scheduler setup, monitoring and secret rotation guidance.

`vite.config.js` uses `base: './'`, so the built site also works from any static sub-path. The
site is an SPA rendered entirely on the client, with a tiny path check in `src/App.jsx`:

- `/` renders the homepage; `/about` renders the About page. Both work on direct navigation and
  refresh.
- `/about/` (trailing slash) is redirected to `/about` by a small Vite dev/preview middleware (so
  the portable `./` asset URLs never resolve under `/about/assets/…`); `index.html` also has an
  inline fallback redirect for plain static hosts.
- Navigation uses regular `<a href>` links (`/about`, `/#services`, `/#projects`, `#contact`).
  When a cross-page hash link such as `/#projects` arrives, `App.jsx` scrolls to the target once
  React has mounted it and honours each section's `scroll-margin-top` under the sticky header.

## Deploy to GitHub Pages

Pushes to `main` run `.github/workflows/deploy.yml`, which builds with `npm run build:pages`
(`vite build --mode pages`) and deploys `dist/` to GitHub Pages:

**https://isaactheskipper.github.io/renocon/**

`--mode pages` switches Vite's base from `./` to `/renocon/`, so assets, images and internal links
resolve under the repository sub-path. The build also emits route entry points for `about`,
`services`, `projects`, `contact`, `builder`, `quote` and `admin` plus a `404.html` fallback, so
direct visits and refreshes on those `/renocon/...` routes work on Pages' static host without an
SPA rewrite. Builder, quotation and admin API calls still require the Node backend (see Known
limitations). Plain `npm run build` keeps the portable relative base for local or sub-path hosting.

## Project map

```
index.html                      document head, favicons, root node
vite.config.js                  react plugin, relative base, strict ports
scripts/
  image-manifest.json           source → slug → width tiers (authoritative image list)
  optimise_images.py            rebuilds public/images/ and docs/CREDITS.md from source photos
  qa/homepage-qa.mjs            Playwright visual + runtime audit (screenshots, reduced motion)
  qa/interactions-qa.mjs        Playwright interaction + overflow audit (homepage + nav to About)
  qa/about-qa.mjs               Playwright About audit: copy, routing, CTAs, responsive, a11y, motion
  create-admin.mjs              creates a Project Builder admin user (no default credentials)
server/                         Express 5 API, SQLite database, auth, uploads, email, static dist/
shared/                         pure pricing config/engine, schema, validation and summaries
tests/                          node:test suites for the pricing engine and API integration
public/
  images/                       67 optimised derivatives (WebP + JPEG tiers, original logo PNGs)
  favicon-64.png, favicon-180.png
src/
  main.jsx                      entry point; imports every stylesheet
  App.jsx                       `/` vs `/about` path switch, per-page title/meta, reveal observer,
                                hash-on-load scrolling
  pages/
    HomePage.jsx                approved homepage composition (unchanged section order)
    AboutPage.jsx               About page composition: header, five sections, shared footer
    BuilderPage.jsx             Project Builder wizard: steps, validation, drafts, live estimate, submit
    QuotePage.jsx               Quotation confirmation page (`/quote?ref=…`)
    AdminPage.jsx               Protected admin dashboard: requests, detail, status, pricing editor
  lib/builderApi.js             Builder API client, upload progress, sessionStorage draft/confirmation
  components/builder/           Wizard steps, per-service configurators, uploader, preview/estimate
  data/content.js               navigation + `navigationFor(page)` / `servicesHref(page)`, contact, projects, services, builder paths
  data/builder.js               Builder media mapping, swatches, upload accept rules, formatters
  data/about.js                 About page principles and capabilities (exact approved copy + image slugs)
  data/images.js                width tiers per image + logo paths
  components/
    Header.jsx                  shared sticky header, route-aware nav, accessible mobile menu dialog
    EnquiryFooter.jsx           shared footer: enquiry panel, route-aware columns, wordmark
    Picture.jsx                 <picture> WebP/JPEG responsive wrapper
    … (homepage sections)
    about/
      AboutIntro.jsx            About 01 — split editorial hero + CTA
      OurStory.jsx              About 02 — photo stage + charcoal typographic panel
      WhatDefines.jsx           About 03 — charcoal heading + asymmetric photo collage + 3 principles
      Capabilities.jsx          About 04 — numbered editorial capability list with supporting photos
      ClosingStatement.jsx      About 05 — oversized closing headline + red pill CTA
  assets/fonts/                 Fraunces (roman + italic) & DM Sans variable WOFF2 + OFL licences
  styles/                       base, header, hero, about, projects, services, craft, footer,
                                about-intro, about-story, about-defines, about-capabilities,
                                about-closing, builder, admin
docs/
  PROJECT_BUILDER.md            Project Builder architecture, pricing rules, env vars, admin/email
                                setup, Stage 2B Supabase path, tests, provisional assumptions,
                                known limitations
  STAGE2B_SCHEDULED_EMAIL.md    Unexecuted pg_cron/pg_net/Vault schedule, preflight, monitoring,
                                rotation and deployment commands for the private email worker
  IMAGE_PLAN.md                 selection rationale, provenance, optimisation pipeline
  CREDITS.md                    per-image credit table generated from the provenance manifests
  QA_REPORT.md                  homepage QA matrix, results, fixes and known limitations
  ABOUT_PAGE_QA.md              About page QA matrix, results, fixes and known limitations
  provenance/                   asset manifests and crawl summaries (source data, untouched)
  reference-pack/               brief + the three supplied visual references (kept for reference)
  about-page-references/        the five supplied About page reference screenshots
screenshots/                    final homepage + About captures, about-qa-results.json, qa-results.json
```

## Homepage sections (`/`)

1. **Header / navigation** — original Renocon logo (never redrawn) left, `ABOUT · SERVICES ·
   PROJECTS · CONTACT · PROJECT BUILDER` right, sticky within the thin dark outer frame. Each link
   opens its dedicated route (`/about`, `/services`, `/projects`, `/contact`, `/builder`). Below
   900px the links move
   into a full-screen charcoal menu (`role="dialog"`, `inert` when closed, focus moves to the first
   link, focus trap, `Esc` closes and returns focus to the toggle, `aria-expanded`, body scroll lock).
2. **Hero** — warm cream canvas, Fraunces headline `spaces crafted with purpose.`, the supporting
   line, a single `EXPLORE OUR PROJECTS ↗` CTA and one dominant, eager-loaded photograph.
3. **About** — solid charcoal panel left, large edge-to-edge photograph right (stacks photo-first on
   mobile), concise verified positioning copy, discreet `EXPLORE OUR SERVICES ↗` in-page link to
   `#services` (the full story now lives on the separate `/about` page).
4. **Selected Projects** — dark charcoal gallery: one featured image, five floating thumbnails on
   desktop, circular prev/next buttons, keyboard `←` `→` `Home` `End`, touch swipe, and a
   horizontally scrollable thumbnail rail below 900px. Cross-fade between stacked slides; polite
   live-region announcement; unique, literal descriptions and verified service categories only.
5. **Services** — `What we create.` editorial list of seven verified services (Kitchens, Wardrobes,
   CNC Services, Office Furniture, Interior Fit-outs, Children's Furniture & Toys, Bespoke Furniture).
   Hover, keyboard focus or click/tap updates the sticky preview image on desktop; below 900px each
   row shows its own thumbnail and tap updates the active state. Rows are disclosure controls, not
   links, because no service detail pages exist.
6. **Craftsmanship** — `Made with precision. Built to last.` on a warm cream band: one large primary
   photograph, two detail photographs and three short process notes (Design, Make, Fit) written
   only from claims supported by the public site.
7. **Enquiry + Footer** — one continuous composition: dark surround, inset rounded warm-cream panel,
   `Let's talk it through.` invitation, `START A CONVERSATION` mailto CTA, four aligned columns
   (contact, address, in-page navigation, services) and an oversized `RENOCON` wordmark rendered as
   a single SVG `<text>` with `textLength` so it always spans the panel without overflow.
8. **Fine print** — under the panel on the charcoal surround: the private-concept disclaimer and
   `Nairobi, Kenya`.

## About page sections (`/about`)

The About page reuses the shared `Header`, `EnquiryFooter` and `Picture` components. Its five
sections follow the five supplied references in `docs/about-page-references/` in order; each has its
own stylesheet. Copy is limited to the approved About text and verified capability names — no
founding year, milestones, awards, certifications, client names or invented projects.

1. **About Renocon** — rounded split editorial hero: warm-paper copy column (eyebrow, Fraunces
   headline `Spaces shaped by experience. Crafted with purpose.`, two approved supporting
   paragraphs, `EXPLORE OUR WORK ↗` → `/#projects`) beside a tall authentic kitchen photograph.
   Stacks copy above a 16:10.5 photo at ≤940px, then tightens further on phones.
2. **Our Story** — full-width interior photograph (`lounge-timber-panelling`) as the stage, with a
   centred charcoal typographic panel overlay: oversized `EXPERIENCE BUILT INTO EVERY DETAIL.`
   heading, small meta row, right-aligned serif lede, and two small columns below (the second
   headed by a red rule). At ≤760px the photo becomes a band above the panel, which overlaps its
   lower edge and switches to left-aligned mobile type.
3. **What Defines Our Work** — charcoal section with `Thoughtful design. Precise execution. Lasting
   quality.`, intro, and an asymmetrical editorial collage: one dominant reception-desk photograph,
   two smaller supporting photographs (sculpted panels, fitted wardrobe) and three numbered
   principles (01 Craftsmanship, 02 Precision, 03 Functionality). Collapses to a two-column
   text/image rhythm at ≤999px and a single sequence at ≤639px.
4. **Our Capabilities** — warm-paper editorial numbered list: oversized serif red numerals, large
   uppercase service names, thin separators, concise approved descriptions and a small supporting
   photograph per row (always visible). Hover/focus animates a soft background wash, shifts the
   name 10px and lifts the image colour. Five rows: Kitchens, Wardrobes, CNC Services, Furniture,
   Interior Fit-outs. No card grid.
5. **Closing Statement** — spacious cream canvas with hairline + micro meta labels, oversized
   `Let's create spaces that make a lasting impression.`, supporting paragraph, and a single
   Renocon-red pill CTA `START A CONVERSATION ↗` → `#contact` (the shared enquiry footer directly
   below on the same page).

Routing on the About page: `ABOUT` is marked `aria-current="page"`; `SERVICES` / `PROJECTS` point
to `/#services` / `/#projects`; `CONTACT` and the closing CTA jump to `#contact` (the shared footer
on About); the brand logo returns to `/`. The footer repeats the same routing and all service links
point to `/#services`.

## Project Builder & quotation backend

Entry points: the main navigation (desktop navbar and mobile menu), the secondary CTA on the
Contact intro (`Build your project & estimate`) and the Footer Explore list all link to
`/builder`; the builder header returns to the website.

- **Wizard (`/builder`)**: 1 Project type (Residential / Commercial) → 2 Services (Kitchens,
  Wardrobes, CNC Services, Furniture, Interior Fit-outs) → 3 per-service configurators → 4 project
  details, contact details and uploads → 5 review and **Request Formal Quotation**. Draft progress
  is kept in `sessionStorage`; invalid steps surface field errors and focus the first issue.
- **Layout**: editorial split-screen on desktop ≥1040px (controls on ivory left; sticky
  photography, material swatches, specifications and live estimate on charcoal right).
  Below 1040px it becomes a single column with a fixed, expandable estimate bar and safe-area
  padding. Animated step transitions are disabled under `prefers-reduced-motion`.
- **Pricing**: centralised and versioned in `shared/pricing-config.js` (seeded
  `2026.1-provisional`, **UNAPPROVED** provisional rates). The pure `shared/pricing-engine.js`
  powers the live preview and the server-authoritative calculation. KES formatting; contingency
  capped at 10% only for incomplete specifications, applied once on the combined base; VAT
  configurable and disabled by default; residential fit-outs never borrow commercial rates and are
  referred for manual assessment; insufficient data shows "Manual assessment required" instead of
  a total.
- **Uploads**: JPG/PNG/WebP (magic-byte checked) and PDF up to 8 files / 10 MB each, stored
  privately in `data/uploads/` (`0700`/`0600`) outside the web root. Each pending upload is linked
  to its submission by id + secret token; progress, thumbnails, remove and replace are supported.
  Attachments are only downloadable through the authenticated admin endpoint.
- **Submission**: `POST /api/builder/quotes` (the default route) validates server-side, recalculates
  pricing, generates a unique `REN-YYYY-00001` reference transactionally, stores an immutable
  pricing snapshot and records internal and customer email attempts. Email is sent with
  `nodemailer` only when SMTP is configured; otherwise the attempts are stored as `not_configured`
  (never faked). An opt-in Stage 2B Supabase `quotes` Edge Function mirrors the payload/response
  contract with persistent idempotency keys, canonical fingerprints, server-side pricing,
  attachment token-hash claims and transactional outbox rows; it is disabled by default
  (`VITE_SUPABASE_QUOTES_ENABLED` must be exactly `true` to opt in).
- **Confirmation (`/quote?ref=…`)**: heading `Your quotation request has been received.` with
  reference, summary, indicative estimate, next steps and links. Uses the cached submission
  payload, or the public non-PII lookup endpoint after a refresh/direct visit.
- **Admin (`/admin`)**: cookie-protected dashboard with no default credentials; search by
  reference/customer/company, status filter, request detail (specs, estimate breakdown, attachments,
  history, notification delivery status), status updates with notes and a pricing editor that saves
  new versions, activates earlier versions and keeps historical request snapshots untouched.
  Bootstrap the first admin via `ADMIN_BOOTSTRAP_EMAIL/PASSWORD` or `scripts/create-admin.mjs`.

Full details, environment variables, database tables, provisional assumptions and test coverage are
in [`docs/PROJECT_BUILDER.md`](docs/PROJECT_BUILDER.md).

## Content and data rules

- **Contact details** (verified against renocon.biz): `info@renocon.biz`, `+254 20 2667770`,
  `+254 20 2667771`, `5 Bandari Road, Nairobi South, Nairobi, Kenya`,
  `P.O. Box 33167 – 00600, Nairobi`.
- **No invented facts:** no founding year (public sources conflict), no client names, awards,
  metrics, testimonials or guarantees. Project titles are literal descriptions of the photographs.
- **No dead links:** all links use regular `<a href>` destinations that exist. On the homepage the
  shared nav keeps in-page anchors (`#services`, `#projects`, `#contact`) and About goes to
  `/about`; the homepage sections keep their IDs. On the About page, Services/Projects resolve to
  homepage anchors (`/#services`, `/#projects`), Contact and the closing CTA resolve to the shared
  footer `#contact`, and the hero CTA goes to `/#projects`. There are no placeholder secondary
  pages, no "view all projects" link and no social links (none could be verified).
- **Imagery:** all photographs and the logo come from the authentic Renocon asset collection.
  No stock, AI-generated or third-party imagery is used. Source credits and manifest rows live in
  `docs/CREDITS.md` and `docs/provenance/`.
- **Excluded assets:** a third-party red-door stock photo (credited to another photographer in the
  manifest), a 600×600 rocking-horse cut-out, 20px social icons and pass-1 duplicates.

## Images and fonts

`npm run images` regenerates every derivative (requires Python 3 + Pillow and the read-only source
folder `~/renocon-assets-pass2`):

- WebP (quality 80, method 6) and progressive JPEG (quality 82) at 720 / 1280 / 1920 widths
  (reception desk: 640 / 1280), never upscaled; 67 files, 8.7 MB total.
- Logo exported from the untouched original PNG with transparent padding trimmed only
  (240 / 480 / 720px wide); favicons cropped from the same emblem band.
- On the homepage, hero, About and the first gallery slide are eager; everything else is
  `loading="lazy"`. On the About page only the opening hero photograph is eager; the story
  background, collage images and capability thumbnails are lazy. `sizes` attributes,
  responsive WebP sources and `object-fit: cover` in fixed-ratio boxes pick a tier at least as
  wide as the rendered box without upscaling, and prevent layout shift.
- Fonts: Fraunces (variable, roman + italic) and DM Sans (variable), latin subsets, self-hosted in
  `src/assets/fonts/` under the SIL Open Font License (licence texts alongside).

## QA

See [`docs/QA_REPORT.md`](docs/QA_REPORT.md) (homepage) and
[`docs/ABOUT_PAGE_QA.md`](docs/ABOUT_PAGE_QA.md) (About page) for the full matrices, commands,
results and known limitations. Screenshots and machine-readable results are in `screenshots/`.

The QA scripts are not project dependencies; they use a Playwright install from the local machine.
With `vite preview` running on port 4173:

```bash
PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node scripts/qa/homepage-qa.mjs
PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node scripts/qa/interactions-qa.mjs
PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node scripts/qa/about-qa.mjs
```

Project Builder automated tests: `npm run test:builder` (pricing rules, full Express API,
Stage 2B canonical/idempotency, pricing/email and static SQL/Edge security assertions). Builder
browser QA was run against the Express-served production build at 1440 / 1024 / 834 / 393 / 375
widths; screenshots are in `screenshots/builder/` (gitignored) and the flow is summarised in
[`docs/PROJECT_BUILDER.md`](docs/PROJECT_BUILDER.md). Stage 2B live Supabase deployment, SMTP
delivery and scheduler execution are **not** tested or verified; local Docker PostgreSQL runtime
checks were run separately against an ephemeral schema approximation.

## Known limitations / next phase

- The marketing concept has five routes: `/`, `/about`, `/builder`, `/admin` and `/quote`. The
  homepage Services, Projects and Contact items are still sections rather than separate pages, so
  links to them resolve to homepage anchors (`/#services`, `/#projects`) or the shared footer
  (`#contact`). The contact CTA still uses `mailto:`; the working multi-step form is the Project
  Builder at `/builder`.
- The Project Builder rates are **UNAPPROVED provisional assumptions** and must be reviewed and
  confirmed by Renocon before being treated as final prices. See the provisional assumptions list
  in `docs/PROJECT_BUILDER.md`.
- Customer quotation submissions and public confirmations can use the deployed Supabase Edge
  Functions when `VITE_SUPABASE_QUOTES_ENABLED=true` is set at build time. Quotation records and
  email notifications are stored in Supabase; the deployed email worker sends notifications using
  the configured SMTP credentials.
- The admin dashboard still uses the legacy Node/SQLite API. Supabase-submitted quotations are
  therefore not yet visible in that dashboard. Do not use the legacy admin dashboard to manage
  Supabase submissions until its read/write path has been migrated and verified.
- The Supabase email worker can be triggered manually. Automated scheduled execution has not yet
  been configured.
- Project category names reflect the services/assets that could actually be verified; categories
  such as Hotels, Healthcare or Residential are not shown because no authentic imagery supports them.
- Doors is omitted from the services list for the same reason (no authentic Doors photograph).
- QA was performed in Chromium (Playwright). Safari and Firefox were not available in this
  environment, and no Lighthouse/axe audit was run.
