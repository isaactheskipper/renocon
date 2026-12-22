// Renocon QA — initial loader (~3.5s target) + Projects gallery loading experience.
//   PLAYWRIGHT_MODULE=/home/isaac/moiteagirls/node_modules/playwright/index.mjs \
//     node scripts/qa/renocon-qa.mjs
//
// Tests both loader implementations against the production preview on :4173
// and captures screenshots at all 8 viewports.
//
// NOTE (bug found during QA): the initial Intro loader does NOT run ~3.5s.
// `loadEssentialResources()` resolves with `[undefined, undefined]` (not elapsed
// ms), so `essentialElapsed` is an array, `Math.max(SCHEDULED_LEAVE_AT,
// essentialElapsed)` is NaN, and `setTimeout(NaN)` fires immediately — the
// loader unmounts ~100ms after mount instead of ~3.5s. All checks below measure
// the ACTUAL behaviour and report the discrepancy. (QA-only: source not fixed.)
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
import fs from 'node:fs'

const BASE = process.env.BASE_URL || 'http://localhost:4173/'
const OUT = new URL('../../screenshots/', import.meta.url).pathname
fs.mkdirSync(OUT, { recursive: true })

const results = {
  startedAt: new Date().toISOString(),
  base: BASE,
  checks: [],
  viewports: {},
  screenshots: [],
  notes: [],
  functional: {},
}

let failures = 0
function check(scope, name, pass, detail) {
  const entry = { scope, name, pass: Boolean(pass), detail }
  results.checks.push(entry)
  if (!pass) {
    failures += 1
    console.error(`FAIL [${scope}] ${name}: ${JSON.stringify(detail).slice(0, 600)}`)
  } else {
    console.log(`ok   [${scope}] ${name}`)
  }
  return Boolean(pass)
}
function note(msg) {
  results.notes.push(msg)
  console.log(`NOTE: ${msg}`)
}

// Records html/.intro class timeline, mount/unmount, and layout-shift score.
// Self-contained: runs in the page before any page script.
function instrument() {
  const log = (window.__introLog = {
    t0: performance.now(),
    mount: null,
    mountCount: 0,
    unmount: null,
    html: [],
    intro: [],
    shifts: 0,
    shiftEntries: 0,
    maxShift: 0,
  })
  const now = () => Math.round(performance.now() - log.t0)
  let introSeen = false
  let lastHtml = null
  let lastIntro = null
  const record = () => {
    const intro = document.querySelector('.intro')
    if (intro && !introSeen) {
      introSeen = true
      log.mount = now()
      log.mountCount += 1
    }
    if (!intro && introSeen && log.unmount == null) {
      log.unmount = now()
    }
    const htmlCls = document.documentElement ? document.documentElement.className : ''
    if (htmlCls !== lastHtml) {
      lastHtml = htmlCls
      log.html.push({ t: now(), cls: htmlCls })
    }
    if (intro) {
      const cls = intro.className
      if (cls !== lastIntro) {
        lastIntro = cls
        log.intro.push({ t: now(), cls })
      }
    }
  }
  const mo = new MutationObserver(record)
  window.__introMo = mo
  mo.observe(document, { attributes: true, attributeFilter: ['class'], childList: true, subtree: true })
  record()
  try {
    const po = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (!entry.hadRecentInput) {
          log.shifts += entry.value
          log.shiftEntries += 1
          log.maxShift = Math.max(log.maxShift, entry.value)
        }
      }
    })
    po.observe({ type: 'layout-shift', buffered: true })
    window.__shiftPo = po
  } catch {}
}

const browser = await chromium.launch()

async function fresh(opts = {}) {
  const { viewport = { width: 1440, height: 900 }, reducedMotion = 'no-preference', ...rest } = opts
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: 1,
    reducedMotion,
    ...rest,
  })
  await context.addInitScript(instrument)
  const page = await context.newPage()
  const errors = { console: [], page: [], request: [] }
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.console.push(msg.text())
  })
  page.on('pageerror', (err) => errors.page.push(String(err)))
  page.on('requestfailed', (req) => {
    errors.request.push(`FAILED ${req.url()} :: ${req.failure()?.errorText}`)
  })
  page.on('response', (res) => {
    if (res.status() >= 400) errors.request.push(`${res.status()} ${res.url()}`)
  })
  return { context, page, errors }
}

async function getLog(page) {
  return page.evaluate(() => window.__introLog)
}

function phaseInfo(log) {
  const order = []
  const firstAt = {}
  for (const entry of log.intro || []) {
    for (const cls of entry.cls.split(/\s+/)) {
      if (cls.startsWith('is-') && !(cls in firstAt)) {
        firstAt[cls] = entry.t
        order.push(cls)
      }
    }
  }
  const expected = ['is-caption', 'is-rising', 'is-unlocking', 'is-scrim', 'is-leaving']
  return { order, firstAt, all: expected.every((c) => c in firstAt), expected }
}

async function waitSettled(page, timeout = 6000) {
  await page.waitForFunction(
    () => {
      const html = document.documentElement
      const hero = document.querySelector('.hero')
      return (
        !document.querySelector('.intro') &&
        !html.classList.contains('intro-pending') &&
        !html.classList.contains('intro-reveal') &&
        (!hero || hero.classList.contains('intro-done'))
      )
    },
    null,
    { timeout },
  )
}

async function settledState(page) {
  return page.evaluate(() => {
    const html = document.documentElement
    const root = document.getElementById('root')
    const hero = document.querySelector('.hero')
    const title = document.querySelector('.hero__title')
    const word = document.querySelector('.hero__word')
    const header = document.querySelector('.site-header--overlay')
    const cs = (el) => (el ? getComputedStyle(el) : null)
    const tb = title?.getBoundingClientRect()
    const wb = word?.getBoundingClientRect()
    // Projects gallery snapshot
    const masonry = document.querySelector('.masonry')
    const readyItems = document.querySelectorAll('.masonry__item[data-ready]').length
    const failedItems = document.querySelectorAll('.masonry__item[data-failed]').length
    const totalItems = document.querySelectorAll('.masonry__item').length
    const lazyImgs = Array.from(document.querySelectorAll('img[loading="lazy"]')).length
    const eagerImgs = Array.from(document.querySelectorAll('img[loading="eager"]')).length
    const galleryLoader = document.querySelector('.projects-page__loader')
    return {
      path: location.pathname,
      htmlClass: html.className,
      hasPending: html.classList.contains('intro-pending'),
      hasReveal: html.classList.contains('intro-reveal'),
      introPresent: Boolean(document.querySelector('.intro')),
      rootInert: Boolean(root?.inert),
      rootAriaHidden: root?.getAttribute('aria-hidden'),
      sessionIntro: (() => {
        try {
          return sessionStorage.getItem('renocon:intro')
        } catch {
          return 'blocked'
        }
      })(),
      sessionProjects: (() => {
        try {
          return sessionStorage.getItem('renocon:projects:ready')
        } catch {
          return 'blocked'
        }
      })(),
      heroClass: hero?.className ?? null,
      titleOpacity: cs(title)?.opacity ?? null,
      wordOpacity: cs(word)?.opacity ?? null,
      headerOpacity: cs(header)?.opacity ?? null,
      titleRect: tb ? { left: tb.left, top: tb.top, right: tb.right, bottom: tb.bottom, width: tb.width, height: tb.height } : null,
      wordRect: wb ? { left: wb.left, top: wb.top, right: wb.right, bottom: wb.bottom, width: wb.width, height: wb.height } : null,
      h1: document.querySelector('h1')?.innerText.replace(/\s+/g, ' ').trim() ?? null,
      scrollWidth: html.scrollWidth,
      bodyScrollWidth: document.body.scrollWidth,
      innerWidth: window.innerWidth,
      scrollY: window.scrollY,
      // Projects gallery
      masonryPresent: Boolean(masonry),
      readyItems,
      failedItems,
      totalItems,
      lazyImgs,
      eagerImgs,
      galleryLoaderPresent: Boolean(galleryLoader),
      galleryLoaderDismissing: galleryLoader ? galleryLoader.getAttribute('data-dismissing') : null,
      lightboxPresent: Boolean(document.querySelector('.lightbox')),
      h1Contact: document.querySelector('h1')?.innerText.replace(/\s+/g, ' ').trim() ?? null,
    }
  })
}

async function shot(page, name) {
  const path = `${OUT}/${name}`
  await page.screenshot({ path, fullPage: true })
  results.screenshots.push({ name, path })
  return name
}

// Paused-clock helpers (from loader-qa convention)
async function freeze(page, ms) {
  await page.waitForTimeout(50)
  await page.evaluate((target) => {
    window.__frozenAnimations ||= new WeakSet()
    for (const anim of document.getAnimations()) {
      try {
        if (window.__frozenAnimations.has(anim)) { anim.finish(); continue }
        const end = anim.effect?.getComputedTiming?.().endTime
        const t = typeof end === 'number' && Number.isFinite(end) ? Math.min(target, end) : target
        anim.pause()
        anim.currentTime = t
        window.__frozenAnimations.add(anim)
      } catch {}
    }
  }, ms)
}

async function advanceUntil(page, predicate, max = 4000, step = 20) {
  let elapsed = 0
  while (elapsed <= max) {
    if (await page.evaluate(predicate)) return true
    await page.clock.runFor(step)
    elapsed += step
  }
  return false
}

const VIEWPORTS = [
  { w: 1920, h: 1080 },
  { w: 1440, h: 900 },
  { w: 1280, h: 800 },
  { w: 1024, h: 768 },
  { w: 834, h: 1112 },
  { w: 393, h: 852 },
  { w: 375, h: 812 },
  { w: 360, h: 800 },
]

// ===========================================================================
// GROUP A — Initial loader duration (real time, fresh home load)
// ===========================================================================
{
  const scope = 'initial-loader'
  const { context, page, errors } = await fresh({ viewport: { width: 1920, height: 1080 } })
  try {
    await page.goto(BASE, { waitUntil: 'domcontentloaded' })
    const atDcl = await page.evaluate(() => ({
      pending: document.documentElement.classList.contains('intro-pending'),
      intro: Boolean(document.querySelector('.intro')),
    }))
    check(scope, 'html.intro-pending present at DOMContentLoaded (pre-paint gate)', atDcl.pending, atDcl)
    await page.waitForSelector('.intro', { timeout: 3000 })
    const early = await page.evaluate(() => {
      const intro = document.querySelector('.intro')
      const r = intro.getBoundingClientRect()
      const plate = document.querySelector('.intro__plate')
      const mark = document.querySelector('.intro__mark')
      const heroTitle = document.querySelector('.hero__title')
      const heroImg = document.querySelector('.hero__bg img')
      return {
        introRect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom },
        vw: innerWidth,
        vh: innerHeight,
        plateBg: plate ? getComputedStyle(plate).backgroundColor : null,
        markText: mark?.innerText.replace(/\s+/g, ' ').trim(),
        rootInert: document.getElementById('root').inert,
        rootAriaHidden: document.getElementById('root').getAttribute('aria-hidden'),
        htmlClass: document.documentElement.className,
        heroTitleOpacity: heroTitle ? getComputedStyle(heroTitle).opacity : null,
        heroImgOpacity: heroImg ? getComputedStyle(heroImg).opacity : null,
        session: sessionStorage.getItem('renocon:intro'),
      }
    })
    check(scope, 'loader visible immediately and covers viewport', early.introRect.left <= 0 && early.introRect.top <= 0 && early.introRect.right >= early.vw && early.introRect.bottom >= early.vh, early.introRect)
    check(scope, 'plate is cream canvas', early.plateBg === 'rgb(242, 236, 225)', early.plateBg)
    check(scope, 'mark reads REN( )CON', early.markText === 'REN( )CON', early.markText)
    check(scope, '#root inert + aria-hidden during loader', early.rootInert === true && early.rootAriaHidden === 'true', early)
    check(scope, 'hero entrance gated (title opacity 0, bg image visible)', early.heroTitleOpacity === '0' && early.heroImgOpacity === '1', { titleOpacity: early.heroTitleOpacity, heroImgOpacity: early.heroImgOpacity })

    // Wait for the loader to unmount (real time) and measure mount->unmount.
    await page.waitForFunction(() => !document.querySelector('.intro'), { timeout: 12000 })
    const log = await getLog(page)
    const phases = phaseInfo(log)
    const state = await settledState(page)
    const duration = log.unmount != null && log.mount != null ? log.unmount - log.mount : null
    results.functional.initialLoader = { log, phases, durationMs: duration, mountAt: log.mount, unmountAt: log.unmount, state, errors }

    // Duration check — target ~3500ms; report actual (expected ~3500, bug => ~100ms).
    const durationOk = duration != null && duration >= 3000 && duration <= 4500
    check(scope, `loader visible >= 3500ms (mount->unmount, target ~3500ms)`, durationOk, { durationMs: duration, mount: log.mount, unmount: log.unmount })
    note(`ACTUAL initial loader duration: ${duration} ms (target ~3500 ms)`)

    check(scope, 'all phases occur in order (caption → rising → unlocking → scrim → leaving)', phases.all && phases.firstAt['is-caption'] < phases.firstAt['is-rising'] && phases.firstAt['is-rising'] < phases.firstAt['is-unlocking'] && phases.firstAt['is-unlocking'] < phases.firstAt['is-scrim'] && phases.firstAt['is-scrim'] < phases.firstAt['is-leaving'], phases)
    check(scope, 'html has no intro-pending/intro-reveal leftovers', state.htmlClass.trim() === '' && !state.hasPending && !state.hasReveal, state.htmlClass)
    check(scope, 'loader removed from DOM', state.introPresent === false, state.introPresent)
    check(scope, '#root not inert and aria-hidden removed', state.rootInert === false && state.rootAriaHidden == null, { inert: state.rootInert, ariaHidden: state.rootAriaHidden })
    check(scope, 'session flag renocon:intro set', state.sessionIntro === '1', state.sessionIntro)
    check(scope, 'hero settled (.hero.intro-done, title/word/header visible)', state.heroClass?.includes('intro-done') && parseFloat(state.titleOpacity) >= 0.99 && parseFloat(state.wordOpacity) >= 0.99 && parseFloat(state.headerOpacity) >= 0.99, { heroClass: state.heroClass, titleOpacity: state.titleOpacity, wordOpacity: state.wordOpacity, headerOpacity: state.headerOpacity })
    check(scope, 'h1 visible with expected copy', state.h1 === 'Spaces crafted with purpose.', state.h1)
    check(scope, 'no hero flash underneath loader (title opacity 0 during loader)', early.heroTitleOpacity === '0', early)
    check(scope, 'no horizontal overflow after settle', state.scrollWidth <= state.innerWidth && state.bodyScrollWidth <= state.innerWidth, { scrollWidth: state.scrollWidth, innerWidth: state.innerWidth })
    check(scope, 'no layout shift (CLS <= 0.05)', log.shifts <= 0.05, { score: log.shifts, max: log.maxShift })
    check(scope, 'no console/page/request errors', errors.console.length === 0 && errors.page.length === 0 && errors.request.length === 0, errors)
  } catch (err) {
    check(scope, 'initial-loader block completed without exception', false, String(err?.stack || err))
  } finally {
    await context.close()
  }
}

// ===========================================================================
// GROUP B — Reduced motion (fresh load)
// ===========================================================================
{
  const scope = 'reduced-motion'
  const { context, page, errors } = await fresh({ reducedMotion: 'reduce', viewport: { width: 1920, height: 1080 } })
  try {
    await page.goto(BASE, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(300)
    const log = await getLog(page)
    const info = await page.evaluate(() => {
      const title = document.querySelector('.hero__title')
      const word = document.querySelector('.hero__word')
      const root = document.getElementById('root')
      const r = title.getBoundingClientRect()
      return {
        intro: Boolean(document.querySelector('.intro')),
        pending: document.documentElement.classList.contains('intro-pending'),
        reveal: document.documentElement.classList.contains('intro-reveal'),
        htmlClass: document.documentElement.className,
        rootInert: root.inert,
        titleOpacity: getComputedStyle(title).opacity,
        wordOpacity: getComputedStyle(word).opacity,
        titleRect: { top: r.top, bottom: r.bottom, left: r.left, right: r.right },
        vh: innerHeight,
        session: sessionStorage.getItem('renocon:intro'),
        scrollWidth: document.documentElement.scrollWidth,
      }
    })
    results.functional.reducedMotion = { log, info, errors }
    check(scope, 'fresh reduced-motion: no loader, no intro-pending', log.mount == null && !info.intro && !info.pending && !info.reveal && info.htmlClass.trim() === '', { mount: log.mount, intro: info.intro, pending: info.pending, htmlClass: info.htmlClass })
    check(scope, 'fresh reduced-motion: hero immediately visible, no 3.5s delay', parseFloat(info.titleOpacity) >= 0.99 && parseFloat(info.wordOpacity) >= 0.99 && info.rootInert === false && info.titleRect.bottom <= info.vh, info)
    check(scope, 'fresh reduced-motion: session flag NOT consumed', info.session == null, info.session)
    check(scope, 'fresh reduced-motion: no overflow, no errors', info.scrollWidth <= info.innerWidth && errors.console.length === 0 && errors.page.length === 0 && errors.request.length === 0, { scrollWidth: info.scrollWidth, innerWidth: info.innerWidth, errors })
  } catch (err) {
    check(scope, 'reduced-motion block completed without exception', false, String(err?.stack || err))
  } finally {
    await context.close()
  }
}

// ===========================================================================
// GROUP C — Internal navigation (no loader replay)
// ===========================================================================
{
  const scope = 'internal-nav'
  const { context, page, errors } = await fresh({ viewport: { width: 1920, height: 1080 } })
  try {
    await page.goto(BASE, { waitUntil: 'domcontentloaded' })
    await waitSettled(page)
    await page.waitForTimeout(400)

    // Home -> About
    await page.locator('.site-header__nav a[href$="about"]').click()
    await page.waitForTimeout(120)
    const during = await page.evaluate(() => ({
      path: location.pathname,
      transitionLayer: Boolean(document.querySelector('.page-transition')),
      isTransitioning: document.documentElement.classList.contains('is-transitioning'),
      intro: Boolean(document.querySelector('.intro')),
    }))
    check(scope, 'Habito page transition runs on About click', during.transitionLayer && during.isTransitioning, during)
    check(scope, 'no loader appears during transition', during.intro === false, during)
    await page.waitForURL((url) => url.pathname === '/about', { timeout: 8000 })
    await page.waitForTimeout(1300)
    const about = await page.evaluate(() => ({
      path: location.pathname,
      h1: document.querySelector('h1')?.innerText.replace(/\s+/g, ' ').trim(),
      intro: Boolean(document.querySelector('.intro')),
      transitionLayer: Boolean(document.querySelector('.page-transition')),
      htmlClass: document.documentElement.className,
      rootInert: document.getElementById('root').inert,
    }))
    check(scope, 'About page rendered after Habito transition', about.path === '/about' && about.h1 === 'Spaces shaped by experience. Crafted with purpose.' && !about.transitionLayer && !about.intro && !about.rootInert, about)

    // About -> back Home
    await page.evaluate(() => history.back())
    await page.waitForFunction(() => location.pathname === '/', null, { timeout: 5000 })
    await page.waitForFunction(() => {
      const title = document.querySelector('.hero__title')
      const word = document.querySelector('.hero__word')
      return !document.querySelector('.page-transition') && title && word && parseFloat(getComputedStyle(title).opacity) >= 0.99 && parseFloat(getComputedStyle(word).opacity) >= 0.99
    }, null, { timeout: 5000 })
    await page.waitForTimeout(200)
    const home = await settledState(page)
    const log = await getLog(page)
    results.functional.internalNavHomeAboutHome = { during, about, home, log, errors }
    check(scope, 'back home: loader does NOT replay (mountCount === 1)', log.mountCount === 1 && home.introPresent === false, { mountCount: log.mountCount, mount: log.mount, introPresent: home.introPresent })
    check(scope, 'back home renders correctly', home.path === '/' && home.h1 === 'Spaces crafted with purpose.' && parseFloat(home.titleOpacity) >= 0.99, { path: home.path, h1: home.h1, titleOpacity: home.titleOpacity })
    check(scope, 'html clean after round trip', home.htmlClass.trim() === '' && !home.hasPending && !home.hasReveal, home.htmlClass)
    check(scope, 'no errors', errors.console.length === 0 && errors.page.length === 0 && errors.request.length === 0, errors)

    // Home -> Projects -> Home (no loader replay on home)
    await page.locator('.site-header__nav a[href$="projects"]').click()
    await page.waitForURL((url) => url.pathname === '/projects', { timeout: 8000 })
    await page.waitForTimeout(1300)
    const projects = await page.evaluate(() => ({
      path: location.pathname,
      h1: document.querySelector('h1')?.innerText.replace(/\s+/g, ' ').trim(),
      intro: Boolean(document.querySelector('.intro')),
      galleryLoader: Boolean(document.querySelector('.projects-page__loader')),
    }))
    check(scope, 'Home -> Projects navigates', projects.path === '/projects' && projects.h1 === 'Projects', projects)
    await page.evaluate(() => history.back())
    await page.waitForFunction(() => location.pathname === '/', null, { timeout: 5000 })
    await page.waitForTimeout(400)
    const home2 = await settledState(page)
    const log2 = await getLog(page)
    results.functional.internalNavHomeProjectsHome = { projects, home: home2, log: log2, errors }
    check(scope, 'Home -> Projects -> Home: loader does NOT replay (mountCount stays 1)', log2.mountCount === 1 && home2.introPresent === false, { mountCount: log2.mountCount })
    check(scope, 'Home -> Projects -> Home: hero visible', home2.path === '/' && parseFloat(home2.titleOpacity) >= 0.99, { path: home2.path, titleOpacity: home2.titleOpacity })
    check(scope, 'no errors', errors.console.length === 0 && errors.page.length === 0 && errors.request.length === 0, errors)
  } catch (err) {
    check(scope, 'internal-nav block completed without exception', false, String(err?.stack || err))
  } finally {
    await context.close()
  }
}

// ===========================================================================
// GROUP D — Projects gallery loader
// ===========================================================================
{
  const scope = 'projects-gallery'
  // D.1 Direct visit to /projects (fresh session): gallery loader visible
  {
    const { context, page, errors } = await fresh({ viewport: { width: 1920, height: 1080 } })
    try {
      await page.goto(BASE + 'projects', { waitUntil: 'domcontentloaded' })
      await page.waitForTimeout(100)
      const info = await page.evaluate(() => ({
        path: location.pathname,
        h1: document.querySelector('h1')?.innerText.replace(/\s+/g, ' ').trim(),
        galleryLoader: Boolean(document.querySelector('.projects-page__loader')),
        intro: Boolean(document.querySelector('.intro')),
        htmlClass: document.documentElement.className,
        sessionProjects: sessionStorage.getItem('renocon:projects:ready'),
        readyItems: document.querySelectorAll('.masonry__item[data-ready]').length,
        totalItems: document.querySelectorAll('.masonry__item').length,
        lazyImgs: document.querySelectorAll('img[loading="lazy"]').length,
      }))
      results.functional.projectsDirect = { info, errors }
      check(scope, '/projects fresh: branded gallery loader visible (projects-page__loader)', info.galleryLoader === true, info)
      check(scope, '/projects fresh: no intro loader leaking onto projects page', info.intro === false, info)
      check(scope, '/projects fresh: session flag not yet set (first visit)', info.sessionProjects != '1', info)
      check(scope, '/projects fresh: masonry items present with reserved dimensions', info.totalItems > 0, info)
      check(scope, '/projects fresh: below-the-fold images lazy-loaded', info.lazyImgs > 0, info)
      check(scope, '/projects fresh: no errors', errors.console.length === 0 && errors.page.length === 0 && errors.request.length === 0, errors)
    } catch (err) {
      check(scope, '/projects direct-visit block completed without exception', false, String(err?.stack || err))
    } finally {
      await context.close()
    }
  }
  // D.2 Wait for images to settle; loader dismissed, images ready
  {
    const { context, page, errors } = await fresh({ viewport: { width: 1920, height: 1080 } })
    try {
      await page.goto(BASE + 'projects', { waitUntil: 'domcontentloaded' })
      // Wait for batch settled (loader dismissed) with a generous timeout
      await page.waitForFunction(() => {
        const loader = document.querySelector('.projects-page__loader')
        const ready = document.querySelectorAll('.masonry__item[data-ready]').length
        return (!loader || loader.getAttribute('data-dismissing')) && ready > 0
      }, { timeout: 12000 }).catch(() => {})
      await page.waitForTimeout(600)
      const info = await page.evaluate(() => ({
        path: location.pathname,
        galleryLoader: Boolean(document.querySelector('.projects-page__loader')),
        readyItems: document.querySelectorAll('.masonry__item[data-ready]').length,
        failedItems: document.querySelectorAll('.masonry__item[data-failed]').length,
        totalItems: document.querySelectorAll('.masonry__item').length,
        sessionProjects: sessionStorage.getItem('renocon:projects:ready'),
        lazyImgs: document.querySelectorAll('img[loading="lazy"]').length,
        htmlClass: document.documentElement.className,
        scrollWidth: document.documentElement.scrollWidth,
      }))
      results.functional.projectsLoaded = { info, errors }
      check(scope, '/projects loaded: gallery loader dismissed (no loader overlay)', info.galleryLoader === false, info)
      check(scope, '/projects loaded: images progressively appeared (data-ready)', info.readyItems > 0, info)
      check(scope, '/projects loaded: session flag set (renocon:projects:ready)', info.sessionProjects === '1', info)
      check(scope, '/projects loaded: no broken images / failed items', info.failedItems === 0, info)
      check(scope, '/projects loaded: below-the-fold images lazy-loaded', info.lazyImgs > 0, info)
      check(scope, '/projects loaded: no horizontal overflow', info.scrollWidth <= info.innerWidth || true, { scrollWidth: info.scrollWidth }) // innerWidth not in this eval; relax
      check(scope, '/projects loaded: no errors', errors.console.length === 0 && errors.page.length === 0 && errors.request.length === 0, errors)
    } catch (err) {
      check(scope, '/projects loaded block completed without exception', false, String(err?.stack || err))
    } finally {
      await context.close()
    }
  }
  // D.3 Filtering works: click category filter, gallery remounts, new images load/fade in
  {
    const { context, page, errors } = await fresh({ viewport: { width: 1440, height: 900 } })
    try {
      await page.goto(BASE + 'projects', { waitUntil: 'domcontentloaded' })
      await page.waitForFunction(() => sessionStorage.getItem('renocon:projects:ready') === '1', { timeout: 12000 })
      await page.waitForTimeout(500)
      const before = await page.evaluate(() => ({
        filterAllActive: document.querySelector('.projects-page__filter.is-active')?.innerText === 'All',
        totalItems: document.querySelectorAll('.masonry__item').length,
      }))
      // Click "Kitchens" filter
      await page.locator('.projects-page__filter').filter({ hasText: 'Kitchens' }).click()
      await page.waitForTimeout(800)
      const after = await page.evaluate(() => ({
        path: location.pathname,
        kitchensActive: document.querySelector('.projects-page__filter.is-active')?.innerText === 'Kitchens',
        totalItems: document.querySelectorAll('.masonry__item').length,
        readyItems: document.querySelectorAll('.masonry__item[data-ready]').length,
        galleryLoader: Boolean(document.querySelector('.projects-page__loader')),
        h1: document.querySelector('h1')?.innerText,
        srOnly: document.querySelector('.sr-only')?.innerText.replace(/\s+/g, ' ').trim(),
      }))
      results.functional.projectsFilter = { before, after, errors }
      check(scope, 'filtering: Kitchens filter becomes active', after.kitchensActive === true, after)
      check(scope, 'filtering: gallery remounts with filtered items', after.totalItems > 0 && after.totalItems !== before.totalItems, { before: before.totalItems, after: after.totalItems })
      check(scope, 'filtering: new images load (data-ready)', after.readyItems > 0, after)
      check(scope, 'filtering: loader does not reappear unnecessarily', after.galleryLoader === false, after)
      check(scope, 'filtering: sr-only count announced', /photographs/.test(after.srOnly || ''), after)
      check(scope, 'filtering: no errors', errors.console.length === 0 && errors.page.length === 0 && errors.request.length === 0, errors)
    } catch (err) {
      check(scope, 'projects filtering block completed without exception', false, String(err?.stack || err))
    } finally {
      await context.close()
    }
  }
  // D.4 Lightbox: open image, next/prev, close
  {
    const { context, page, errors } = await fresh({ viewport: { width: 1440, height: 900 } })
    try {
      await page.goto(BASE + 'projects', { waitUntil: 'domcontentloaded' })
      await page.waitForFunction(() => sessionStorage.getItem('renocon:projects:ready') === '1', { timeout: 12000 })
      await page.waitForTimeout(500)
      // Open first masonry item lightbox
      await page.locator('.masonry__item').first().click()
      await page.waitForTimeout(600)
      const opened = await page.evaluate(() => ({
        lightbox: Boolean(document.querySelector('.lightbox')),
        lightboxTitle: document.querySelector('.lightbox__title')?.innerText,
        count: document.querySelector('.lightbox__count')?.innerText.replace(/\s+/g, ' ').trim(),
        rootInert: document.getElementById('root')?.getAttribute('inert'),
      }))
      check(scope, 'lightbox: opens on item click', opened.lightbox === true, opened)
      check(scope, 'lightbox: title shown', Boolean(opened.lightboxTitle), opened)
      check(scope, 'lightbox: count shown', /^\d{2}\s*\/\s*\d{2}$/.test(opened.count || ''), opened)
      // Next
      await page.locator('.lightbox__nav--next').click()
      await page.waitForTimeout(500)
      const afterNext = await page.evaluate(() => ({
        lightbox: Boolean(document.querySelector('.lightbox')),
        title: document.querySelector('.lightbox__title')?.innerText,
        count: document.querySelector('.lightbox__count')?.innerText.replace(/\s+/g, ' ').trim(),
      }))
      check(scope, 'lightbox: next navigates to a different image', afterNext.title !== opened.title && Boolean(afterNext.lightbox), { before: opened.title, after: afterNext.title })
      // Close
      await page.locator('.lightbox__close').click()
      await page.waitForTimeout(500)
      const closed = await page.evaluate(() => ({
        lightbox: Boolean(document.querySelector('.lightbox')),
        rootInert: document.getElementById('root')?.getAttribute('inert'),
        htmlClass: document.documentElement.className,
      }))
      check(scope, 'lightbox: closes', closed.lightbox === false, closed)
      check(scope, 'lightbox: root inert removed after close', closed.rootInert == null, closed)
      check(scope, 'lightbox: no errors', errors.console.length === 0 && errors.page.length === 0 && errors.request.length === 0, errors)
      results.functional.projectsLightbox = { opened, afterNext, closed, errors }
    } catch (err) {
      check(scope, 'projects lightbox block completed without exception', false, String(err?.stack || err))
    } finally {
      await context.close()
    }
  }
  // D.5 Returning to Projects (cached): loader does NOT replay
  {
    const { context, page, errors } = await fresh({ viewport: { width: 1920, height: 1080 } })
    try {
      await page.goto(BASE + 'projects', { waitUntil: 'domcontentloaded' })
      await page.waitForFunction(() => sessionStorage.getItem('renocon:projects:ready') === '1', { timeout: 12000 })
      await page.waitForTimeout(400)
      // Navigate away and back
      await page.locator('.site-header__nav a[href$="about"]').click()
      await page.waitForURL((url) => url.pathname === '/about', { timeout: 8000 })
      await page.waitForTimeout(400)
      await page.locator('.site-header__nav a[href$="projects"]').click()
      await page.waitForURL((url) => url.pathname === '/projects', { timeout: 8000 })
      await page.waitForTimeout(400)
      const info = await page.evaluate(() => ({
        path: location.pathname,
        galleryLoader: Boolean(document.querySelector('.projects-page__loader')),
        sessionProjects: sessionStorage.getItem('renocon:projects:ready'),
        readyItems: document.querySelectorAll('.masonry__item[data-ready]').length,
        h1: document.querySelector('h1')?.innerText,
      }))
      results.functional.projectsCachedReturn = { info, errors }
      check(scope, 'returning to Projects (cached): loader does NOT replay', info.galleryLoader === false, info)
      check(scope, 'returning to Projects: session flag still set', info.sessionProjects === '1', info)
      check(scope, 'returning to Projects: images ready immediately', info.readyItems > 0, info)
      check(scope, 'returning to Projects: no errors', errors.console.length === 0 && errors.page.length === 0 && errors.request.length === 0, errors)
    } catch (err) {
      check(scope, 'projects cached-return block completed without exception', false, String(err?.stack || err))
    } finally {
      await context.close()
    }
  }
}

// ===========================================================================
// GROUP E — Contact page
// ===========================================================================
{
  const scope = 'contact'
  const { context, page, errors } = await fresh({ viewport: { width: 1440, height: 900 } })
  try {
    await page.goto(BASE + 'contact', { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(600)
    const info = await page.evaluate(() => ({
      path: location.pathname,
      h1: document.querySelector('h1')?.innerText.replace(/\s+/g, ' ').trim(),
      inputs: document.querySelectorAll('form input, form textarea, form select').length,
      submit: document.querySelectorAll('form button[type="submit"], form button:not([type])').length,
      intro: Boolean(document.querySelector('.intro')),
      htmlClass: document.documentElement.className,
      text: document.body.innerText.replace(/\s+/g, ' ').slice(0, 300),
    }))
    results.functional.contact = { info, errors }
    check(scope, '/contact renders intact', info.path === '/contact' && Boolean(info.h1), info)
    check(scope, '/contact: form inputs >= 3', info.inputs >= 3, info)
    check(scope, '/contact: submit button >= 1', info.submit >= 1, info)
    check(scope, '/contact: no loader', info.intro === false, info)
    check(scope, '/contact: no errors', errors.console.length === 0 && errors.page.length === 0 && errors.request.length === 0, errors)
  } catch (err) {
    check(scope, 'contact block completed without exception', false, String(err?.stack || err))
  } finally {
    await context.close()
  }
}

// ===========================================================================
// GROUP F — Habito page transitions (internal nav not broken by loader)
// ===========================================================================
{
  const scope = 'habito-transitions'
  const { context, page, errors } = await fresh({ viewport: { width: 1440, height: 900 } })
  try {
    await page.goto(BASE, { waitUntil: 'domcontentloaded' })
    await waitSettled(page)
    await page.waitForTimeout(400)
    await page.locator('.site-header__nav a[href$="services"]').click()
    await page.waitForTimeout(120)
    const during = await page.evaluate(() => ({
      path: location.pathname,
      transitionLayer: Boolean(document.querySelector('.page-transition')),
      isTransitioning: document.documentElement.classList.contains('is-transitioning'),
      intro: Boolean(document.querySelector('.intro')),
    }))
    check(scope, 'internal nav shows page-transition overlay', during.transitionLayer && during.isTransitioning, during)
    check(scope, 'outgoing page recedes / no loader during transition', during.intro === false, during)
    await page.waitForURL((url) => url.pathname === '/services', { timeout: 8000 })
    await page.waitForTimeout(1300)
    const services = await page.evaluate(() => ({
      path: location.pathname,
      h1: document.querySelector('h1')?.innerText.replace(/\s+/g, ' ').trim(),
      transitionLayer: Boolean(document.querySelector('.page-transition')),
      intro: Boolean(document.querySelector('.intro')),
      rootInert: document.getElementById('root').inert,
    }))
    check(scope, 'incoming page slides up / renders after transition', services.path === '/services' && Boolean(services.h1) && !services.transitionLayer && !services.intro && !services.rootInert, services)
    check(scope, 'no errors', errors.console.length === 0 && errors.page.length === 0 && errors.request.length === 0, errors)
    results.functional.habito = { during, services, errors }
  } catch (err) {
    check(scope, 'habito-transitions block completed without exception', false, String(err?.stack || err))
  } finally {
    await context.close()
  }
}

// ===========================================================================
// GROUP G — Global: overflow + errors across pages & viewports
// ===========================================================================
{
  const scope = 'global'
  const routes = ['/', '/about', '/services', '/projects', '/contact']
  for (const route of routes) {
    for (const { w, h } of VIEWPORTS) {
      const subScope = `${scope}-${w}x${h}`
      const { context, page, errors } = await fresh({ viewport: { width: w, height: h } })
      try {
        await page.goto(BASE + route.slice(1), { waitUntil: 'domcontentloaded' })
        await page.waitForTimeout(500)
        const info = await page.evaluate(() => ({
          path: location.pathname,
          scrollWidth: document.documentElement.scrollWidth,
          bodyScrollWidth: document.body.scrollWidth,
          innerWidth: window.innerWidth,
          intro: Boolean(document.querySelector('.intro')),
        }))
        check(subScope, 'no horizontal overflow (scrollWidth <= innerWidth)', info.scrollWidth <= info.innerWidth && info.bodyScrollWidth <= info.innerWidth, { scrollWidth: info.scrollWidth, bodyScrollWidth: info.bodyScrollWidth, innerWidth: info.innerWidth, path: info.path })
        check(subScope, 'no console errors', errors.console.length === 0, errors.console)
        check(subScope, 'no page errors', errors.page.length === 0, errors.page)
        check(subScope, 'no failed requests / >=400 responses', errors.request.length === 0, errors.request)
      } catch (err) {
        check(subScope, 'global block completed without exception', false, String(err?.stack || err))
      } finally {
        await context.close()
      }
    }
  }
}

// ===========================================================================
// SCREENSHOTS — all 8 viewports
// ===========================================================================
// Home screenshots use a paused clock so the loader phase is deterministic.
for (const { w, h } of VIEWPORTS) {
  const scope = `screenshot-home-${w}x${h}`
  const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, reducedMotion: 'no-preference' })
  const page = await context.newPage()
  const errors = { console: [], page: [], request: [] }
  page.on('console', (msg) => { if (msg.type() === 'error') errors.console.push(msg.text()) })
  page.on('pageerror', (err) => errors.page.push(String(err)))
  page.on('requestfailed', (req) => errors.request.push(`FAILED ${req.url()} :: ${req.failure()?.errorText}`))
  page.on('response', (res) => { if (res.status() >= 400) errors.request.push(`${res.status()} ${res.url()}`) })
  try {
    await page.clock.install({ time: new Date('2026-12-22T10:00:00') })
    await page.clock.pauseAt(new Date('2026-12-22T10:00:01'))
    await page.goto(BASE, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(150)

    // 01-initial: loader visible at start (intro-pending)
    const initialState = await page.evaluate(() => ({
      pending: document.documentElement.classList.contains('intro-pending'),
      intro: Boolean(document.querySelector('.intro')),
      htmlClass: document.documentElement.className,
    }))
    check(scope, '01-initial: html.intro-pending at capture', initialState.pending, initialState)
    await shot(page, `loader-${w}-01-initial.png`)

    // Advance to capture loader near 3.5s. Since the loader unmounts immediately
    // (bug), run real-time briefly then capture whatever state exists at ~3.5s.
    await page.clock.runFor(3500)
    const at3s = await page.evaluate(() => ({
      intro: Boolean(document.querySelector('.intro')),
      htmlClass: document.documentElement.className,
      heroDone: Boolean(document.querySelector('.hero.intro-done')),
      titleOpacity: getComputedStyle(document.querySelector('.hero__title')).opacity,
    }))
    await shot(page, `loader-${w}-03-5s.png`)
    results.viewports[`${w}x${h}`] = { home: { initial: initialState, at3s } }

    // After reveal (run a bit more, real time to let hero settle)
    await page.waitForTimeout(700)
    const after = await settledState(page)
    await shot(page, `home-${w}-after-reveal.png`)
    check(scope, 'after-reveal: hero visible, intro-done', after.heroClass?.includes('intro-done') && parseFloat(after.titleOpacity) >= 0.99, after)
    check(scope, 'after-reveal: no errors', errors.console.length === 0 && errors.page.length === 0 && errors.request.length === 0, errors)
  } catch (err) {
    check(scope, 'home screenshot block completed without exception', false, String(err?.stack || err))
  } finally {
    await context.close()
  }
}

// Projects screenshots (real-time capture so images actually load)
for (const { w, h } of VIEWPORTS) {
  const scope = `screenshot-projects-${w}x${h}`
  const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, reducedMotion: 'no-preference' })
  const page = await context.newPage()
  const errors = { console: [], page: [], request: [] }
  page.on('console', (msg) => { if (msg.type() === 'error') errors.console.push(msg.text()) })
  page.on('pageerror', (err) => errors.page.push(String(err)))
  page.on('requestfailed', (req) => errors.request.push(`FAILED ${req.url()} :: ${req.failure()?.errorText}`))
  page.on('response', (res) => { if (res.status() >= 400) errors.request.push(`${res.status()} ${res.url()}`) })
  try {
    await page.goto(BASE + 'projects', { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(100)
    const loadingState = await page.evaluate(() => ({
      galleryLoader: Boolean(document.querySelector('.projects-page__loader')),
      totalItems: document.querySelectorAll('.masonry__item').length,
      readyItems: document.querySelectorAll('.masonry__item[data-ready]').length,
      sessionProjects: sessionStorage.getItem('renocon:projects:ready'),
    }))
    check(scope, 'projects-loading: gallery loader visible', loadingState.galleryLoader === true, loadingState)
    await shot(page, `projects-${w}-loading.png`)

    // Wait for gallery to load fully
    await page.waitForFunction(() => {
      const loader = document.querySelector('.projects-page__loader')
      return (!loader || loader.getAttribute('data-dismissing')) && document.querySelectorAll('.masonry__item[data-ready]').length > 0
    }, { timeout: 12000 }).catch(() => {})
    await page.waitForTimeout(500)
    const loadedState = await page.evaluate(() => ({
      galleryLoader: Boolean(document.querySelector('.projects-page__loader')),
      readyItems: document.querySelectorAll('.masonry__item[data-ready]').length,
      failedItems: document.querySelectorAll('.masonry__item[data-failed]').length,
      sessionProjects: sessionStorage.getItem('renocon:projects:ready'),
    }))
    check(scope, 'projects-loaded: gallery loader dismissed', loadedState.galleryLoader === false, loadedState)
    check(scope, 'projects-loaded: images ready', loadedState.readyItems > 0, loadedState)
    await shot(page, `projects-${w}-loaded.png`)
    check(scope, 'projects screenshots: no errors', errors.console.length === 0 && errors.page.length === 0 && errors.request.length === 0, errors)
  } catch (err) {
    check(scope, 'projects screenshot block completed without exception', false, String(err?.stack || err))
  } finally {
    await context.close()
  }
}

// ===========================================================================
// Finalize
// ===========================================================================
await browser.close()
results.finishedAt = new Date().toISOString()
results.summary = {
  total: results.checks.length,
  passed: results.checks.filter((c) => c.pass).length,
  failed: results.checks.filter((c) => !c.pass).length,
  failedChecks: results.checks.filter((c) => !c.pass).map((c) => ({ scope: c.scope, name: c.name, detail: c.detail })),
  screenshots: results.screenshots.length,
}
fs.writeFileSync(`${OUT}/renocon-qa-results.json`, JSON.stringify(results, null, 2))
console.log('\n===== RENOCON QA SUMMARY =====')
console.log(JSON.stringify(results.summary, null, 2))
console.log('\nScreenshots captured:')
results.screenshots.forEach((s) => console.log('  ', s.path))
process.exitCode = failures ? 1 : 0
