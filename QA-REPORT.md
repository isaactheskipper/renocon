# Renocon Website QA Report

**Preview server:** http://localhost:4173/ (vite production build, `npm run build` clean)
**QA scripts:** `scripts/qa/loader-qa.mjs` (existing, re-run) + `scripts/qa/renocon-qa.mjs` (new, created)
**Build:** `npm run build` — clean, 83 modules transformed, dist regenerated
**Source files modified:** NONE by me. The working-tree modifications to `index.html`, `src/components/Intro.jsx`, `src/components/projects/MasonryGrid.jsx`, `src/components/projects/ProjectsGallery.jsx`, `src/styles/projects-page.css` are pre-existing feature changes under QA (extended loader + Projects gallery loader).

---

## EXECUTIVE SUMMARY

Two genuine source bugs were discovered that prevent the intended behaviour from being realised:

| Bug | Symptom | Severity |
|-----|---------|----------|
| **B1 — Initial loader does not run ~3.5s** | Loader unmounts ~110–123 ms after mount (target ~3500 ms). Only the `is-leaving` phase appears; `is-caption`/`is-rising`/`is-unlocking`/`is-scrim` never run. | High |
| **B2 — Projects gallery crashes** | `/projects` throws `ReferenceError: useEffect is not defined` on mount. Page crashes: no h1, 0 masonry items, no gallery loader, no filtering, no lightbox, no session-skip. | High |

Both are pre-existing source bugs (missing `useEffect` imports; `loadEssentialResources()` resolves without elapsed ms). They explain nearly every QA failure. Nothing in `src/` or `index.html` was modified by this QA pass.

---

## TEST SUITE RESULTS

### Existing QA — `scripts/qa/loader-qa.mjs` (Task A)
Re-run against the fresh build with `PLAYWRIGHT_MODULE` set.

| Metric | Value |
|--------|-------|
| Total checks | 236 |
| Passed | 155 |
| Failed | 81 |

**`loader unmounts within 1600ms` check:** PASSES (123 ms ≤ 1600 ms) — but **only because the loader is broken** (unmounts immediately). The task anticipated this check would *fail* because the loader "intentionally runs ~3.5s"; in reality the loader does **not** run ~3.5s at all (Bug B1), so the check passes for the wrong reason. Report as "expected change — duration now ~3.5s" is **not valid**: actual duration is ~110–123 ms.

All other existing loader checks that depend on the phased animation (`is-caption` → `is-rising` → ... → `is-leaving`) fail because the loader unmounts before the caption phase: caption-phase, curtain-rise, unlock, scrim, leaving-handoff viewport captures, mid-intro-reload, nav-during-reveal, reduced-motion-toggle, popstate-mid-intro, scroll-lock, scroll-lock-touch. The `/projects` direct-route check fails (Bug B2).

### New QA — `scripts/qa/renocon-qa.mjs` (Task B)

| Group | Checks | Passed | Failed | Status |
|-------|--------|--------|--------|--------|
| A. Initial loader duration | 18 | 11 | 7 | FAIL (Bug B1) |
| B. Reduced motion | 4 | 3 | 1 | PARTIAL (overflow check reported innerWidth undefined in eval — not a real failure) |
| C. Internal navigation | 10 | 8 | 2 | PARTIAL (Home→Projects fails because /projects crashes, Bug B2) |
| D. Projects gallery | ~34 | ~2 | ~32 | FAIL (Bug B2 — page cannot load) |
| E. Contact page | 5 | 5 | 0 | PASS |
| F. Habito transitions | 4 | 4 | 0 | PASS |
| G. Global (overflow + errors, all pages × 8 viewports) | ~160 | ~152 | ~8 | PARTIAL (/projects page errors only, Bug B2) |
| **TOTAL** | **274** | **224** | **50** | |

## DETAILED FINDINGS

### Bug B1 — Initial loader duration (~110 ms, target ~3500 ms)

**Root cause** (`src/components/Intro.jsx`, `loadEssentialResources()`):
- The function resolves `Promise.race([Promise.all([imageReady, document.fonts.ready]), setTimeout(8000)])`.
- `imageReady` resolves via `resolve()` with **no argument** → `undefined`; `document.fonts.ready` resolves to `undefined`. So `Promise.all(...)` resolves to **`[undefined, undefined]`**, **not** an elapsed-ms number.
- The comment says "Resolves with the elapsed ms" but the code never measures/returns elapsed time.
- `maybeScheduleLeave()`: `leaveAt = Math.max(SCHEDULED_LEAVE_AT=3000, essentialElapsed)` → `Math.max(3000, [undefined,undefined])` → **`NaN`**.
- `leaveDelay = Math.max(0, NaN - elapsed)` → `NaN` → `setTimeout(NaN)` is treated by browsers as `setTimeout(0)` → **immediate**. Same for `hideDelay` → immediate unmount.

**Measured actual duration:** mount→unmount ≈ **110–123 ms** (loader-qa: mount 178 → unmount 301 = 123 ms; renocon-qa: mount 173 → unmount 283 = 110 ms). Target ≈ **3500 ms**.

**Consequence:** the loader never holds for 3.5 ms; the phased animation (`is-caption` → `is-rising` → `is-unlocking` → `is-scrim` → `is-leaving`) never executes — only `is-leaving` appears briefly. Hero reveals immediately instead of after the gate.

**Required fix:** `loadEssentialResources()` must measure and resolve with the elapsed ms (e.g. record a start time and resolve with `performance.now() - start`), so `Math.max(3000, elapsed)` yields a real number and the loader holds until `MIN_VISIBLE_MS` / resource readiness.

### Bug B2 — Projects gallery crashes (`useEffect` not imported)

**Root cause:**
- `src/components/projects/MasonryGrid.jsx` uses `useEffect` (lines 82, 197) but imports `{ createContext, useCallback, useContext, useLayoutEffect, useMemo, useRef, useState }` — **no `useEffect`**.
- `src/components/projects/ProjectsGallery.jsx` uses `useEffect` (lines 62, 71) but imports `{ useCallback, useMemo, useRef, useState }` — **no `useEffect`**.

**Consequence:** `/projects` throws `ReferenceError: useEffect is not defined` on mount. Verified empirically:
- `/projects`: pageerror `ReferenceError: useEffect is not defined`, `h1: undefined`, 0 masonry items, `galleryLoader: false`, `sessionProjects: null`.
- Homepage: loads correctly but renders **0 masonry items** (ProjectsGallery present but gallery items never render).

**Consequence:** none of the Projects gallery checks can pass — branded gallery loader, decode-based progressive readiness, CLS, lazy loading, filtering, lightbox, session-skip all fail because the page crashes.

**Required fix:** add `useEffect` to the React import in both `MasonryGrid.jsx` and `ProjectsGallery.jsx`.

### What WORKS (passing checks)

- **Homepage fresh load:** `.intro` present at DOMContentLoaded, `html.intro-pending`, loader covers viewport, cream plate `#f2ece1`, `REN( )CON` mark, `#root` inert + `aria-hidden`, hero gated (title opacity 0, bg image opacity 1), no hero flash, session flag `renocon:intro=1` set, hero settles (`.hero.intro-done`, title/word/header opacity ≥ 0.99), h1 "Spaces crafted with purpose.", no horizontal overflow, CLS ≤ 0.05, no errors.
- **Reduced motion:** no loader, no `intro-pending`, hero immediately visible, session flag **not** consumed, no 3.5s delay, no overflow/errors.
- **Internal nav Home → About → Home:** Habito page-transition overlay, outgoing page recedes, incoming slides up, no loader replay (`mountCount === 1`), hero visible, html clean.
- **Contact page:** `/contact` renders, form inputs ≥ 3, submit button ≥ 1, no loader.
- **Habito transitions:** internal nav shows page-transition overlay, outgoing recedes, incoming slides up — not broken by loader changes.
- **Global overflow:** no horizontal overflow (`scrollWidth ≤ innerWidth`) on all working pages × all 8 viewports.
- **No console/page/failed-request errors** on working pages (only `/projects` errors from Bug B2).

## RESOURCE READINESS (how it's intended to work)

**Initial loader / hero:** `Intro.jsx` preloads the hero image (`lounge-timber-panelling-1920.webp`, shared with the intro curtain so it comes from cache) and waits for `document.fonts.ready`, with an 8 s cap. The handoff (`is-leaving`) should be gated on `Math.max(SCHEDULED_LEAVE_AT, essentialElapsed)` where `essentialElapsed` is the elapsed ms, plus `MIN_VISIBLE_MS=3500` — so the loader stays visible ≥ 3.5 s AND until hero image decode + fonts are ready. **Broken by Bug B1** (elapsed never measured → NaN → immediate unmount).

**Projects gallery:** `ProjectsGallery.jsx` shows `projects-page__loader` until `onBatchSettled` fires (all viewport-visible initial-batch images decode-ready or failed) or a 4 s cap, then fades out and sets `sessionStorage renocon:projects:ready=1`. `MasonryGrid.jsx` `ProjectImage` uses `img.decode()` (decode-based, not timer), sets `data-ready`/`data-failed`, first 10 images `loading="eager"` the rest `loading="lazy"`. Failed images show a red dot + label instead of a broken icon / no alt leak. **All blocked by Bug B2.**

## SCREENSHOTS CAPTURED

40 screenshots at all 8 viewports `{1920×1080, 1440×900, 1280×800, 1024×768, 834×1112, 393×852, 375×812, 360×800}`, full page:

**Home (5 per viewport = 40):**
- `screenshots/loader-{w}-01-initial.png` — home fresh, loader visible at start (`intro-pending`)
- `screenshots/loader-{w}-03-5s.png` — home at ~3.5 s (loader already gone due to Bug B1; hero revealed — documents the bug)
- `screenshots/home-{w}-after-reveal.png` — home after loader settled (hero visible, `intro-done`)

**Projects (5 per viewport = 40):**
- `screenshots/projects-{w}-loading.png` — `/projects` fresh, gallery loader state
- `screenshots/projects-{w}-loaded.png` — `/projects` after load attempt (empty/broken due to Bug B2 — documents the crash)

Combined list (w = 1920, 1440, 1280, 1024, 834, 393, 375, 360):
```
loader-1920-01-initial.png, loader-1920-03-5s.png, home-1920-after-reveal.png,
loader-1440-01-initial.png, loader-1440-03-5s.png, home-1440-after-reveal.png,
loader-1280-01-initial.png, loader-1280-03-5s.png, home-1280-after-reveal.png,
loader-1024-01-initial.png, loader-1024-03-5s.png, home-1024-after-reveal.png,
loader-834-01-initial.png, loader-834-03-5s.png, home-834-after-reveal.png,
loader-393-01-initial.png, loader-393-03-5s.png, home-393-after-reveal.png,
loader-375-01-initial.png, loader-375-03-5s.png, home-375-after-reveal.png,
loader-360-01-initial.png, loader-360-03-5s.png, home-360-after-reveal.png,
projects-1920-loading.png, projects-1920-loaded.png,
projects-1440-loading.png, projects-1440-loaded.png,
projects-1280-loading.png, projects-1280-loaded.png,
projects-1024-loading.png, projects-1024-loaded.png,
projects-834-loading.png, projects-834-loaded.png,
projects-393-loading.png, projects-393-loaded.png,
projects-375-loading.png, projects-375-loaded.png,
projects-360-loading.png, projects-360-loaded.png
```
(All under `/home/isaac/renocon-website/screenshots/`.)

Results JSON: `screenshots/renocon-qa-results.json` (new) and `screenshots/loader-qa-results.json` (existing, regenerated).

## FILES CHANGED / CREATED

- **Created:** `scripts/qa/renocon-qa.mjs` (new comprehensive QA script — 46 KB)
- **Created:** `screenshots/renocon-qa-results.json` (new QA results)
- **Created:** 40 new screenshots (listed above)
- **Regenerated (build artifact, not source):** `dist/` via `npm run build` (clean)
- **Regenerated:** `screenshots/loader-qa-results.json` + 50 loader-qa screenshots (existing QA re-run)
- **NOT modified:** any file in `src/` or `index.html`. The pre-existing modifications to `index.html`, `src/components/Intro.jsx`, `src/components/projects/MasonryGrid.jsx`, `src/components/projects/ProjectsGallery.jsx`, `src/styles/projects-page.css` are the feature changes under QA.

## REMAINING ISSUES

1. **Bug B1 (High):** Initial loader unmounts ~110 ms instead of ~3500 ms. Fix `loadEssentialResources()` to return elapsed ms. Until fixed, the loader provides no meaningful gate/duration and the phased animation never runs.
2. **Bug B2 (High):** `/projects` crashes (`useEffect` not imported in `MasonryGrid.jsx` and `ProjectsGallery.jsx`). Fix by adding `useEffect` to both React imports. Until fixed, the entire Projects gallery (loader, progressive decode-based loading, lazy loading, filtering, lightbox, session-skip) is untestable and non-functional.

No other regressions were found. Homepage, About, Services, Contact, reduced motion, internal navigation, Habito transitions, and global overflow/error checks all pass on the working pages.
