# Renocon Ltd — Homepage & About Page Redesign Concept

A private, local-only redesign concept for **Renocon Ltd** (Nairobi): bespoke interiors, joinery,
furniture and architectural fit-outs.

> **Status:** private concept, not an official website. Not affiliated with or authorised by
> Renocon Ltd. It is hosted only as a `noindex, nofollow` preview on GitHub Pages. The enquiry CTA
> opens the visitor's email client addressed to `info@renocon.biz`; there is no backend, form
> service, analytics or tracking.

The site is implemented as two linked pages:

- **Homepage (`/`)** — one continuous, editorial composition of eight sections (unchanged from the
  approved homepage design).
- **About page (`/about`)** — five sections in the approved reference order: About Renocon, Our
  Story, What Defines Our Work, Our Capabilities and a closing statement, followed by the shared
  enquiry / footer composition.

Both use authentic Renocon photography from `~/renocon-assets-pass2`, the original Renocon logo
artwork and self-hosted open-source fonts.

## Stack

- **Vite 8** + **React 19** (JavaScript / JSX — no TypeScript)
- Plain, hand-written CSS in separate files per section (`src/styles/`)
- Vanilla `IntersectionObserver` scroll reveals and CSS transitions (no animation libraries)
- Runtime dependencies: `react`, `react-dom` only
- Dev dependencies: `vite`, `@vitejs/plugin-react`

## Run locally

```bash
npm install
npm run dev        # http://localhost:5173  (strict port)
npm run build      # production bundle in dist/
npm run preview    # http://localhost:4173  (strict port, serves dist/)
```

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
resolve under the repository sub-path. The build also emits `about/index.html`,
`services/index.html` and `404.html`, so direct visits and refreshes on `/renocon/about` and
`/renocon/services` work on Pages' static host without an SPA rewrite. Plain `npm run build` keeps
the portable relative base for local or sub-path hosting.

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
  data/content.js               navigation + `navigationFor(page)` / `servicesHref(page)`, contact, projects, services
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
  styles/                       base, header, hero, about, projects, services, craft, footer, and
                                about-intro, about-story, about-defines, about-capabilities, about-closing
docs/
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
   PROJECTS · CONTACT` right, sticky within the thin dark outer frame. `ABOUT` opens `/about`;
   the other items remain in-page anchors on the homepage. Below 900px the links move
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

## Known limitations / next phase

- The concept has two pages: the homepage (`/`) and the About page (`/about`). Services, Projects
  and Contact are still sections rather than separate pages, so links to them resolve to
  homepage anchors (`/#services`, `/#projects`) or the shared footer (`#contact`). The enquiry CTA
  uses `mailto:`; there is no working form endpoint.
- Project category names reflect the services/assets that could actually be verified; categories
  such as Hotels, Healthcare or Residential are not shown because no authentic imagery supports them.
- Doors is omitted from the services list for the same reason (no authentic Doors photograph).
- No real form is included; wiring a working enquiry destination would require a verified endpoint.
- QA was performed in Chromium (Playwright). Safari and Firefox were not available in this
  environment, and no Lighthouse/axe audit was run.
