# QA Report — Renocon Homepage Redesign Concept

> **Addendum — About page added (19 December 2026):** the homepage report below remains the
> record of the original homepage QA. The site now also includes the five-section About page at
> `/about` (plus minimal route-aware changes to `App.jsx`, `Header`, `EnquiryFooter`,
> `content.js` and `vite.config.js`). The About page has its own complete report in
> [`ABOUT_PAGE_QA.md`](ABOUT_PAGE_QA.md). After the About work, `homepage-qa.mjs` and an updated
> `interactions-qa.mjs` were re-run against the final build: both exited 0 with zero console,
> page or network errors, zero page overflow, zero broken images and all interaction checks
> passing; homepage section components and section stylesheets were not modified. Where the
> original text below says navigation is in-page only or that no About page exists, that is
> superseded by the addendum and `ABOUT_PAGE_QA.md`.

- **Date:** 19 December 2026
- **Scope:** complete homepage (plus the later About page at `/about`, documented separately) in
  `/home/isaac/renocon-website` (private local concept; nothing deployed or published)
- **Build under test:** `dist/` from `npm run build` (Vite 8.4.4, React 19.3.1,
  `@vitejs/plugin-react` 6.3.1) served by `vite preview` at `http://localhost:4173/`
- **Browser:** bundled Playwright 1.66.0 Chromium (headless), device scale factor 1
- **QA scripts:** `scripts/qa/homepage-qa.mjs`, `scripts/qa/interactions-qa.mjs`
  (Playwright loaded from the machine's local npx cache via `PLAYWRIGHT_MODULE`; not added to
  `package.json`), plus `scripts/qa/about-qa.mjs` for the About addendum
- **Machine-readable results:** `screenshots/qa-results.json` (homepage),
  `screenshots/about-qa-results.json` (About page)

## Commands run

```bash
npm install
npm run build
npx vite preview --port 4173 --strictPort &        # or: npm run preview
PLAYWRIGHT_MODULE=<local playwright/index.mjs> node scripts/qa/homepage-qa.mjs
PLAYWRIGHT_MODULE=<local playwright/index.mjs> node scripts/qa/interactions-qa.mjs
npm run images                                      # Python 3 + Pillow 12.3.0
```

Final production build output (after the About page was added; homepage assets grew only by the
About styles/markup and shared routing helpers):

| Asset | Size | Gzip |
|---|---|---|
| `dist/index.html` | 1.18 kB | 0.63 kB |
| CSS (`dist/assets/index-*.css`) | 49.88 kB | 10.33 kB |
| JS (`dist/assets/index-*.js`) | 253.22 kB | 76.95 kB |
| Fraunces roman / italic WOFF2 | 67.38 / 81.54 kB | — |
| DM Sans WOFF2 | 62.72 kB | — |

`public/images/` holds 67 files (8.7 MB): 11 photographs × 3 width tiers × 2 formats, reception
desk at 2 tiers × 2 formats, and 3 logo PNGs. Build completes with no warnings beyond the size
table.

## Visual QA matrix

Screenshots are in `screenshots/`. Per-viewport captures: `*-hero.png` is the initial viewport at
the top of the page; `*-top/about/projects/services/craft/contact.png` are viewport captures with
the section scrolled just below the sticky header; `*-full.png` is the full-page render in the
fully revealed state.

| Viewport | Hero | About | Projects | Services | Craft | Contact | Full page | Extra |
|---|---|---|---|---|---|---|---|---|
| Desktop 1440×900 | `desktop-1440-hero.png` | `-about.png` | `-projects.png` | `-services.png` | `-craft.png` | `-contact.png` | `-full.png` (1440×6271) | `-projects-slide6.png`, `-services-hover.png`, `-reduced-motion-footer.png` |
| Tablet 834×1112 | `tablet-834-hero.png` | `-about.png` | `-projects.png` | `-services.png` | `-craft.png` | `-contact.png` | `-full.png` (834×6299) | `-menu-open.png` |
| Mobile 390×844 | `mobile-390-hero.png` | `-about.png` | `-projects.png` | `-services.png` | `-craft.png` | `-contact.png` | `-full.png` (390×5254) | `-menu-open.png`, `-menu-focus.png`, `-projects-slide4.png`, `-services-active.png` |
| Small mobile | `mobile-320-hero.png`, `mobile-360-hero.png` | — | — | — | — | — | — | overflow sweep covers 320–1920 |

### Layout review notes

- **Desktop 1440:** asymmetric cream hero (Fraunces display headline with indented second line,
  single CTA, 16:10.6 photo); charcoal About split 41.5 / 58.5 with text panel left, photo right;
  dark gallery with a centred 73%-width feature, 2 floating thumbs left and 3 right, circular
  controls bottom-right and caption bottom-left; Services headline right-aligned above a 7-row
  list with sticky 4:4.7 preview; Craftsmanship with a large primary panel and two stacked detail
  images; footer as a rounded cream panel inset in charcoal with a 4-column directory and a
  1238px-wide `RENOCON` wordmark inside a 1364px panel.
- **Tablet 834 (≤860 layout switch):** hero stacks copy above a 16:10.5 photo and the headline
  scales to 89.6px; About puts the photo first, then the charcoal panel; the gallery switches to
  a full-width 16:10.6 feature with a six-item horizontal thumbnail rail and no floating thumbs;
  Services drops the sticky preview and shows 76px inline thumbnails; Craftsmanship stacks the
  primary image above two side-by-side detail images; footer columns become a 2×2 grid.
- **Mobile 390 / 360 / 320:** frame narrows to 8px, gutters to 20px. Hero is tight: eyebrow,
  two-line headline, supporting line, CTA, 4:4.5 portrait crop, caption — all visible in the
  first 844px viewport with the photo beginning above the fold. Services list uses 64px thumbs
  and full (untruncated) copy. Footer columns remain 2×2 and the wordmark spans 319px inside the
  358px panel; at 320 it spans 249px inside 288px. No text is clipped at 320 (headline wraps to
  four lines by design).
- **Sticky header:** remains inside the outer dark frame at every breakpoint (`top: var(--frame)`);
  section anchors land 108px from the viewport top on desktop, clear of the 84px header + frame.

## Runtime results (`screenshots/qa-results.json`)

| Check | Desktop 1440 | Tablet 834 | Mobile 390 |
|---|---|---|---|
| `documentElement.scrollWidth` vs viewport | 1440 = 1440 | 834 = 834 | 390 = 390 |
| Page height | 6271 px | 6299 px | 5254 px |
| Broken images | 0 | 0 | 0 |
| Console errors / page errors / failed requests / HTTP ≥400 | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 |
| `h1` text | `spaces crafted with purpose.` | same | same |
| Self-hosted fonts active (`document.fonts.check`) | Fraunces, Fraunces italic, DM Sans: true | true | true |
| Reveal targets still hidden after scrolling page | 0 of 22 | 0 of 21 (only `.services__preview`, `display:none` at this width) | 0 of 21 (same) |
| `<img>` elements / missing `alt` attribute | 38 / 0 | 38 / 0 | 38 / 0 |

**Reduced motion (1440, `prefers-reduced-motion: reduce`):** all 22 `[data-reveal]` elements are
marked in view on load and 0 are hidden (`opacity < 0.99` or `visibility: hidden`); the hero
headline is visible; `html { scroll-behavior: auto }`; sampled transition duration is `1e-06s`
(global reduced-motion override); the footer capture `desktop-1440-reduced-motion-footer.png`
renders fully without scroll-triggered reveals.

**Image delivery:** 36 of 38 `<img>` elements resolve to WebP (the other two are the PNG logo in
the header and mobile menu); the JPEG tiers exist only as `<picture>` fallbacks. Eager: hero,
About, logo and gallery slide 1. Lazy: gallery slides 2–6, floating thumbs, rail thumbs, service
previews/thumbs and craftsmanship images. During the audit, unloaded `<img>` nodes were only
CSS-hidden duplicates: on desktop, the 6 mobile-rail thumbnails and 7 inline mobile service
thumbnails (all `display: none` at that breakpoint) were the only lazy images not fetched; every
image that is actually rendered was requested and returned `200`. Lazy requests are triggered by
scrolling and
were observed completing well before each interaction screenshot (e.g. all six gallery slides and
all seven service previews).

## Interaction results (`scripts/qa/interactions-qa.mjs`, exit 0)

All assertions passed; no console, page or request errors occurred in any session.

### Links

Every `a[href]` in the page was enumerated: `#main`, `#top`, `#about` (section id), `#services`,
`#projects`, `#contact`, `mailto:info@renocon.biz`, `tel:+254202667770`,
`tel:+254202667771`, plus `/about` for the About nav/footer links after the About page was added
(the interaction script's link audit was updated to accept `/about` and `/#…` homepage
destinations). No empty, `#`, external, or unresolved links; every hash target exists in the DOM.
The mobile menu contains the same navigation links plus `mailto:info@renocon.biz` and
`tel:+254202667770`. The footer columns repeat the four navigation items (`ABOUT` → `/about`,
others `#services`, `#projects`, `#contact`) and link all six service names to `#services` (one
in-page destination, no fabricated service URLs).

### Header / anchor navigation

- Desktop in-page links (`SERVICES`, `PROJECTS`, `CONTACT`) scroll to the target section with the
  heading clear of the sticky header: measured `#projects` top = 108 px. `ABOUT` now opens the
  dedicated `/about` page (asserted `h1 = Spaces shaped by experience. Crafted with purpose.` and
  About document title); it no longer scrolls to the homepage `#about` section. The homepage
  `#about` section itself and `#top` brand link are unchanged.
- Hero CTA `EXPLORE OUR PROJECTS ↗` → `#projects` (top 108 px). Homepage About section link
  `EXPLORE OUR SERVICES ↗` → `#services` (unchanged).

### Selected Projects gallery

- Initial live-region text: `Project 1 of 6: White handleless kitchen — Kitchens`.
- Next button → `Project 2 of 6: Open-plan workspace`, counter `02 / 06`.
- `ArrowRight` on the focused control → project 3; `ArrowLeft` → project 2; `Home` → 1; `ArrowLeft`
  from 1 wraps to project 6 (`Reception desk & joinery`); exactly one slide is active at a time,
  active slide `opacity: 1` and non-active slide `aria-hidden="true"`.
- Five floating thumbnails on desktop, each with `aria-label="Show <title> — <category>"`; clicking
  each one selects that project, updates the live region and moves focus to the feature region so
  keyboard `←`/`→` works immediately. Re-selecting via `Enter` on a floating thumb works;
  `ArrowRight` on the feature advances exactly one project.
- Mobile: six rail thumbnails; tapping thumb 4 selects `Fitted wardrobe`, sets `is-active`,
  `aria-current="true"` and updates the live region; the rail auto-centres the active thumb by
  scrolling only the rail. Next button → project 5. Synthesised touch swipe left → project 6;
  swipe right → project 5.
- Screenshots: `desktop-1440-projects-slide6.png`, `mobile-390-projects-slide4.png`.

### Services

- Seven rows, all named on the public site and each backed by an authentic Renocon photograph.
- Desktop: hovering each of the seven rows in turn makes the matching preview frame active
  (`is-active`), updates the preview tag and moves `aria-pressed="true"` to that row. Keyboard
  focus on row 5 (`Interior Fit-outs`) selects frame 5 and tag `Interior Fit-outs`. Clicking row 3
  updates the rendered tag to `CNC SERVICES`.
- Mobile (390, touch): `.services__preview` is `display:none`, inline `.service__thumb` images are
  visible, and tapping row 3 sets `aria-pressed` on row 3.
- Screenshots: `desktop-1440-services-hover.png` (captured mid-cross-fade during the automated
  hover sweep), `mobile-390-services-active.png`.

### Mobile / tablet navigation

At 834 and 390 the desktop nav is `display:none` and the `MENU` toggle is visible.

| Check | Result |
|---|---|
| Initially: `aria-expanded="false"`, menu `visibility: hidden`, `inert` | pass |
| Toggle tap: `aria-expanded="true"`, menu `visibility: visible`, `opacity: 1`, `inert` removed, `body.menu-open` set | pass |
| Focus lands on first menu link (`About`) after opening | pass |
| 8 focusable controls inside the dialog (`#mobile-menu a[href], button`); `Shift+Tab` from first wraps to last; `Tab` from last wraps to first; repeated `Tab` never leaves the dialog | pass |
| `Escape` closes the menu, removes `body.menu-open`, restores focus to the `MENU` toggle and sets `aria-expanded="false"` | pass |
| Re-open, tap `Services`: menu closes, page scrolls to `#services` below the header | pass |
| Tablet 834 menu: nav block vertically centred between header bar and contact footer | pass (`tablet-834-menu-open.png`) |
| Screenshots | `mobile-390-menu-open.png`, `mobile-390-menu-focus.png`, `tablet-834-menu-open.png` |

### Overflow sweep (320 → 1920)

Viewports tested: 320, 360, 390, 430, 600, 768, 834, 900, 1024, 1180, 1280, 1366, 1440, 1920.
At every width `documentElement.scrollWidth === window.innerWidth` (zero page-level horizontal
overflow, including at the 860/861 and 899/900 layout thresholds). The element scan flags only
`img` nodes using the 1.001 finish state of the reveal scale animation; each extends ≤0.5% beyond
its own box inside an `overflow: hidden/clip` media wrapper, so nothing is visibly clipped or
scrollable. No text elements, buttons, figures or the wordmark extend beyond the viewport.
Wordmark SVG width always equals the panel content width (e.g. 1440 → 1238px in 1364px panel;
390 → 319px in 358px panel; 320 → 249px in 288px panel).

### Structure / accessibility audit

- **Heading outline:** `H1 spaces crafted with purpose.` → `H2 Considered interiors, made for how
  you live and work.` → `H2 Selected projects` → `H2 What we create.` → `H2 Made with precision.
  Built to last.` → `H3 Design / Make / Fit` → `H2 Let's talk it through.` One `h1`; no skipped
  levels.
- **IDs:** no duplicates.
- **Buttons:** every `<button>` has an accessible name from text or `aria-label`.
- **Images:** 38 `<img>` elements, 0 missing `alt`; 12 meaningful descriptions (hero, About,
  gallery feature slides, craftsmanship) and 26 empty `alt=""` decorative/duplicate images inside
  labelled buttons, `aria-hidden` previews, or adjacent captions.
- **Target sizes:** automated scan for visible links/buttons under 24px in either dimension now
  returns an empty list at 1440, 834 and 390 (footer directory links were padded to ≥24px high).
- **ARIA:** gallery live region is `role="status"`-equivalent via `aria-live="polite"` on a
  visually hidden `<p>`; controls have `aria-label="Previous project"` / `"Next project"`;
  thumbnails expose `aria-current`; services buttons expose `aria-pressed`; menu toggle exposes
  `aria-expanded`, `aria-controls`, `aria-haspopup="dialog"`; closed dialog is `inert`; preview
  stacks are `aria-hidden="true"`; the oversized wordmark SVG is `aria-hidden="true"`; the skip
  link is the first focusable element.
- **Focus visibility:** global `:focus-visible` red outline; light-on-dark overrides for circular
  gallery buttons, mobile menu links, and CTA; gallery feature receives programmatic focus after
  thumbnail selection (`tabIndex={-1}`, no visible ring needed for pointer selection).
- **Colour contrast (WCAG AA normal text ≥ 4.5:1):** body ink `#191613` on cream `#f2ece1`
  15.32:1 (15.87:1 on paper); muted text darkened to `#6a6256` → 5.11 on cream, 5.29 on paper,
  4.63 on cream-2, 4.75 on the footer panel; small red numerals/period accents on light surfaces
  use `#bf241f` (5.12 on cream, 5.30 on paper, 4.64 on cream-2, 4.76 on panel); small cream labels
  on charcoal surfaces use opacities ≥ 0.58 → ≥ 5.91:1 (footer meta and mobile-menu labels at 0.62
  → 6.5–6.6:1; light eyebrow on the About panel ≈ 8:1); white/cream on `#bf241f` hover fills is
  5.57 / 4.74.
- **Reduced motion:** CSS override collapses all animation/transition durations to 0.001ms,
  removes `scroll-behavior: smooth`, and the reveal script marks everything visible immediately;
  the mobile menu and gallery remain functional without motion; no autoplaying or looping motion.

## Issues found during QA and fixes applied

| # | Issue found | Fix | Verification |
|---|---|---|---|
| 1 | Image reveals (`data-reveal="image"`) never fired: the `clip-path: inset(0 0 100% 0)` sat on the observed element itself, zeroing its IntersectionObserver ratio in Chromium, so About photo, Services preview and all Craftsmanship photos stayed invisible. | Replaced clip-path reveal with opacity + translateY on the container and a 1.07 → 1.001 scale settle on the image. | All reveal targets reach `is-inview` by scrolling; reduced-motion still hides none. |
| 2 | `.hero__place { display: none }` in the ≤860px media query was overridden by the more specific `.hero__eyebrow p { display: flex }`, so “Nairobi, Kenya” stayed in the mobile eyebrow, wrapped the left label and overflowed the clipped hero at ≤360px (offender `P.hero__place [228..336]` at 320). | Scoped the rule as `.hero__eyebrow .hero__place`; tightened eyebrow type at ≤560px, ≤389px and ≤345px so the label stays on one line from 320px up. | Hero eyebrow single line at 320–430; no text overflow in sweep. |
| 3 | Mobile service descriptions were clamped to two lines with an ellipsis, truncating factual copy. | Removed `-webkit-line-clamp`; rows expand naturally. | `mobile-390-services.png`, `mobile-390-services-active.png`. |
| 4 | Several small labels were just under 4.5:1 contrast (404-style meta text at 4.16, hint line 4.16, muted on cream-2 4.05, red numerals 3.7–3.8). | Darkened `--muted` to `#6a6256`, introduced `--red-deep: #bf241f` for small light-surface red text/hover fills, raised cream opacities on dark labels to 0.58–0.62. | Contrast calculations above. |
| 5 | On mobile the 6-item thumbnail rail did not keep the active thumb in view when changed by buttons/swipe. | Added a rail-only `scrollTo` effect keyed on the active index (horizontal only, `auto` under reduced motion, no-op when the rail is hidden). | Mobile interactions test passes; `mobile-390-projects-slide4.png`. |
| 6 | Tablet (834×1112) mobile menu left a large empty area between the nav links and footer. | For 600–899px, vertically centre the nav block between header bar and footer. | `tablet-834-menu-open.png`. |
| 7 | Footer directory links were 20–23px tall on touch layouts (below the 24px target guideline). | Gave directory links `padding-block: 3px`, tightened gap to 2px and line-height to 1.5. | Target-size scan returns none at 390/834/1440. |

## Requirements checklist against the brief

| Requirement | Status | Evidence |
|---|---|---|
| Sections in order: Header, Hero, About, Selected Projects, Services, Craftsmanship, Enquiry+Footer | Pass | `src/App.jsx`, `desktop-1440-full.png` |
| Vite + React + JavaScript, separate CSS per section, no Tailwind/Redux/TS/unused deps | Pass | `package.json` (2 runtime, 2 dev deps), `src/styles/*` |
| Original logo preserved, not redrawn | Pass | `public/images/logo-renocon-*.png` (derived from original PNG, alpha-trimmed only), header/footer/menu |
| Original nav labels `ABOUT SERVICES PROJECTS CONTACT`, in-page anchors (About now routes to `/about`, see addendum) | Pass | link audit |
| Thin dark outer frame, sticky header, accessible animated mobile menu | Pass | screenshots, menu assertions |
| Hero cream, exact headline & support line, single `EXPLORE OUR PROJECTS ↗`, dominant real photo, tight mobile | Pass | `h1` audit, `*-hero.png` |
| About solid info panel + edge-to-edge photo, `ABOUT` label, factual copy, discreet in-page link, non-green panel, mobile recompose | Pass | `*-about.png` |
| Projects dark gallery: central feature, floating thumbs, circular prev/next, keyboard/touch/ARIA, discreet titles, mobile rail | Pass | gallery assertions, `desktop-1440-projects*.png`, `mobile-390-projects*.png` |
| Services `What we create.` editorial list, dividers, hover/focus preview + touch equivalent, 7 verified services, no invented routes | Pass | services assertions, `*-services*.png` |
| Craftsmanship `Made with precision. Built to last.` cream, primary + details, only supported claims | Pass | `*-craft.png` |
| Enquiry + Footer one composition: dark surround, rounded cream panel, two-level invitation, aligned columns, oversized responsive wordmark, subtle reveal, working CTA | Pass | `*-contact.png`; CTA `mailto:info@renocon.biz` |
| Restrained reveals, reduced motion, no scroll hijacking/parallax/loops | Pass | reduced-motion run; only IO reveals + short hover/menu/carousel transitions |
| No founding year, invented names/awards/metrics/social links/placeholder pages/stock imagery | Pass | content audit; `docs/CREDITS.md` |
| Local run + build + visual QA at ~1440 / ~834 / ~390 with screenshots | Pass | this report and `screenshots/` |

## Remaining limitations and untested items

- **Browsers:** QA ran in headless Chromium only (Playwright). Firefox and WebKit/Safari were not
  available and could not be exercised; `container-type`, `inert`, `fetchPriority`, `overflow:
  clip` and SVG `textLength` are standards-based and supported in current evergreen browsers, but
  visual parity there is unverified. `backdrop-filter` has the usual graceful fallback (solid
  translucent backgrounds).
- **Tools not run:** no Lighthouse performance/accessibility audit and no axe-core scan were
  available offline; accessibility checks above are custom assertions, source review and
  calculated contrast ratios. No unit-test runner is configured (none needed for this static
  composition).
- **Two-page scope (supersedes the original single-page limitation):** the site now has the
  homepage (`/`) and the About page (`/about`). There are still no separate Services, Projects
  index, Service detail or Contact pages, and the service rows on the homepage remain preview
  selectors rather than links. Nav links to those areas resolve to homepage sections or the
  shared footer (`/#services`, `/#projects`, `#contact`); the About closing CTA and enquiry CTA
  rely on the shared footer and the visitor's configured mail client via `mailto:`.
- **Copy and categories:** project titles are literal descriptions of the supplied photographs
  rather than official project names, which were not available. Only categories supported by the
  imagery/manifests are shown; Doors is omitted (no authentic photograph). Founding year, team
  size, metrics and social profiles are deliberately absent because they could not be verified.
- **Image provenance caveat:** the source manifests are themselves crawls of public pages, and the
  selected photos are those verified in `docs/provenance/` and `docs/IMAGE_PLAN.md`; the full-size
  source collection at `~/renocon-assets-pass2` was left untouched.
- **QA scripts** depend on a local Playwright installation supplied via `PLAYWRIGHT_MODULE`; they
  are not wired into npm scripts or CI, and screenshot/full-page captures emulate scroll reveals
  by stepping through reveal elements before the full-page shot.
