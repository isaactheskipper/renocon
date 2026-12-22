// Loader (Intro) QA — run against the production preview on :4173.
//   PLAYWRIGHT_MODULE=/home/isaac/moiteagirls/node_modules/playwright/index.mjs \
//     node scripts/qa/loader-qa.mjs
// Functional tests run in real time; screenshots use Playwright's paused clock
// plus Web Animations freezing so each phase is captured deterministically.
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
import fs from 'node:fs'

const BASE = process.env.BASE_URL || 'http://localhost:4173/'
const OUT = new URL('../../screenshots/', import.meta.url).pathname
fs.mkdirSync(OUT, { recursive: true })

const results = {
  startedAt: new Date().toISOString(),
  base: BASE,
  checks: [],
  functional: {},
  viewports: {},
  screenshots: [],
  notes: [],
}

let failures = 0
function check(scope, name, pass, detail) {
  const entry = { scope, name, pass: Boolean(pass), detail }
  results.checks.push(entry)
  if (!pass) {
    failures += 1
    console.error(`FAIL [${scope}] ${name}: ${JSON.stringify(detail)}`)
  } else {
    console.log(`ok   [${scope}] ${name}`)
  }
  return Boolean(pass)
}
function note(msg) {
  results.notes.push(msg)
}

// Records html/.intro class timeline, mount/unmount, and layout-shift score.
// Must be self-contained (runs in the page before any page script).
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
  mo.observe(document, {
    attributes: true,
    attributeFilter: ['class'],
    childList: true,
    subtree: true,
  })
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
  } catch {
    // Layout shift API unavailable.
  }
}

const browser = await chromium.launch()

async function fresh(opts = {}) {
  const { viewport = { width: 1440, height: 900 }, ...rest } = opts
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: 1,
    reducedMotion: 'no-preference',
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
  return { order, firstAt, all: ['is-caption', 'is-rising', 'is-unlocking', 'is-scrim', 'is-leaving'].every((c) => c in firstAt) }
}

async function waitSettled(page, timeout = 5000) {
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
    return {
      htmlClass: html.className,
      hasPending: html.classList.contains('intro-pending'),
      hasReveal: html.classList.contains('intro-reveal'),
      introPresent: Boolean(document.querySelector('.intro')),
      rootInert: Boolean(root?.inert),
      rootAriaHidden: root?.getAttribute('aria-hidden'),
      session: (() => {
        try {
          return sessionStorage.getItem('renocon:intro')
        } catch {
          return 'blocked'
        }
      })(),
      heroClass: hero?.className ?? null,
      titleOpacity: cs(title)?.opacity ?? null,
      titleTransform: cs(title)?.transform ?? null,
      titleVisible: cs(title)?.visibility ?? null,
      wordOpacity: cs(word)?.opacity ?? null,
      wordTransform: cs(word)?.transform ?? null,
      headerOpacity: cs(header)?.opacity ?? null,
      titleRect: tb ? { left: tb.left, top: tb.top, right: tb.right, bottom: tb.bottom, width: tb.width, height: tb.height } : null,
      wordRect: wb ? { left: wb.left, top: wb.top, right: wb.right, bottom: wb.bottom, width: wb.width, height: wb.height } : null,
      h1: document.querySelector('h1')?.innerText.replace(/\s+/g, ' ').trim() ?? null,
      scrollWidth: html.scrollWidth,
      bodyScrollWidth: document.body.scrollWidth,
      innerWidth: window.innerWidth,
      scrollY: window.scrollY,
      path: location.pathname,
    }
  })
}

// ===========================================================================
// 1. Fresh session home load (real time)
// ===========================================================================
{
  const scope = 'fresh-load'
  const { context, page, errors } = await fresh()
  try {
    await page.goto(BASE, { waitUntil: 'domcontentloaded' })
    const atDcl = await page.evaluate(() => ({
      pending: document.documentElement.classList.contains('intro-pending'),
      intro: Boolean(document.querySelector('.intro')),
    }))
    check(scope, 'html.intro-pending present at DOMContentLoaded (pre-paint gate)', atDcl.pending, atDcl)
    await page.waitForSelector('.intro', { timeout: 2000 })
    const early = await page.evaluate(() => {
      const intro = document.querySelector('.intro')
      const plate = document.querySelector('.intro__plate')
      const root = document.getElementById('root')
      const mark = document.querySelector('.intro__mark')
      const r = intro.getBoundingClientRect()
      return {
        introClass: intro.className,
        introRect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom },
        vw: innerWidth,
        vh: innerHeight,
        plateBg: plate ? getComputedStyle(plate).backgroundColor : null,
        markText: mark?.innerText.replace(/\s+/g, ' ').trim(),
        markParts: mark ? Array.from(mark.children).map((el) => el.textContent.trim()) : [],
        rootInert: root.inert,
        rootAriaHidden: root.getAttribute('aria-hidden'),
        htmlClass: document.documentElement.className,
        heroTitleOpacity: getComputedStyle(document.querySelector('.hero__title')).opacity,
        heroImgOpacity: getComputedStyle(document.querySelector('.hero__bg img')).opacity,
        heroImgAnimation: getComputedStyle(document.querySelector('.hero__bg img')).animationName,
      }
    })
    check(scope, 'loader visible immediately and covers viewport', early.introRect.left <= 0 && early.introRect.top <= 0 && early.introRect.right >= early.vw && early.introRect.bottom >= early.vh, early.introRect)
    check(scope, 'plate is cream canvas', early.plateBg === 'rgb(242, 236, 225)', early.plateBg)
    check(scope, 'mark reads REN( )CON', early.markParts[0] === 'REN' && early.markParts[1] === '(' && early.markParts[early.markParts.length - 2] === ')' && early.markParts[early.markParts.length - 1] === 'CON', early.markParts)
    check(scope, '#root inert + aria-hidden during loader', early.rootInert === true && early.rootAriaHidden === 'true', early)
    check(scope, 'hero entrance gated (title opacity 0, bg image visible at rest)', early.heroTitleOpacity === '0' && early.heroImgOpacity === '1' && early.heroImgAnimation === 'none', early)

    await waitSettled(page)
    await page.waitForTimeout(500)
    const log = await getLog(page)
    const phases = phaseInfo(log)
    const state = await settledState(page)
    const duration = log.unmount != null && log.mount != null ? log.unmount - log.mount : null
    const revealSeen = (log.html || []).some((e) => e.cls.split(/\s+/).includes('intro-reveal'))

    results.functional.freshLoad = {
      log,
      phases,
      durationMs: duration,
      mountAt: log.mount,
      unmountAt: log.unmount,
      state,
      errors,
      cls: { score: Number(log.shifts.toFixed(5)), entries: log.shiftEntries, max: Number(log.maxShift.toFixed(5)) },
    }

    check(scope, 'all phases occur in order (caption → rising → unlocking → scrim → leaving)', phases.all && phases.firstAt['is-caption'] < phases.firstAt['is-rising'] && phases.firstAt['is-rising'] < phases.firstAt['is-unlocking'] && phases.firstAt['is-unlocking'] < phases.firstAt['is-scrim'] && phases.firstAt['is-scrim'] < phases.firstAt['is-leaving'], phases)
    check(scope, 'loader unmounts within 1600ms of mount', duration != null && duration <= 1600, { durationMs: duration, mount: log.mount, unmount: log.unmount })
    check(scope, 'html.intro-reveal applied during handoff', revealSeen, log.html)
    check(scope, 'html has no intro-pending/intro-reveal leftovers', state.htmlClass.trim() === '' && !state.hasPending && !state.hasReveal, state.htmlClass)
    check(scope, 'loader removed from DOM', state.introPresent === false, state.introPresent)
    check(scope, '#root not inert and aria-hidden removed', state.rootInert === false && state.rootAriaHidden == null, { inert: state.rootInert, ariaHidden: state.rootAriaHidden })
    check(scope, 'session flag renocon:intro set', state.session === '1', state.session)
    check(scope, 'hero settled (.hero.intro-done, title/word/header visible)', state.heroClass?.includes('intro-done') && parseFloat(state.titleOpacity) >= 0.99 && parseFloat(state.wordOpacity) >= 0.99 && parseFloat(state.headerOpacity) >= 0.99, { heroClass: state.heroClass, titleOpacity: state.titleOpacity, wordOpacity: state.wordOpacity, headerOpacity: state.headerOpacity })
    check(scope, 'h1 visible with expected copy', state.h1 === 'Spaces crafted with purpose.', state.h1)
    check(scope, 'no horizontal overflow after settle', state.scrollWidth <= state.innerWidth && state.bodyScrollWidth <= state.innerWidth, { scrollWidth: state.scrollWidth, bodyScrollWidth: state.bodyScrollWidth, innerWidth: state.innerWidth })
    check(scope, 'no layout shift (CLS <= 0.05)', log.shifts <= 0.05, { score: log.shifts, entries: log.shiftEntries, max: log.maxShift })
    check(scope, 'no console/page/request errors', errors.console.length === 0 && errors.page.length === 0 && errors.request.length === 0, errors)

    // --- 2. Reload in the same context: no replay ---
    const scope2 = 'reload-same-context'
    await page.reload({ waitUntil: 'networkidle' })
    await page.waitForTimeout(800)
    const log2 = await getLog(page)
    const state2 = await settledState(page)
    results.functional.reloadSameContext = { log: log2, state: state2, errors }
    check(scope2, 'loader does not replay on reload', log2.mount == null && !state2.introPresent, { mount: log2.mount, introPresent: state2.introPresent })
    check(scope2, 'no intro-pending/reveal after reload', state2.htmlClass.trim() === '' && !state2.hasPending && !state2.hasReveal, state2.htmlClass)
    check(scope2, 'hero visible/usable after reload', parseFloat(state2.titleOpacity) >= 0.99 && parseFloat(state2.wordOpacity) >= 0.99 && state2.rootInert === false && state2.h1 === 'Spaces crafted with purpose.', { titleOpacity: state2.titleOpacity, wordOpacity: state2.wordOpacity, inert: state2.rootInert, h1: state2.h1 })
    check(scope2, 'no errors after reload', errors.console.length === 0 && errors.page.length === 0 && errors.request.length === 0, errors)
  } catch (err) {
    check(scope, 'fresh-load block completed without exception', false, String(err?.stack || err))
  } finally {
    await context.close()
  }
}

// ===========================================================================
// 3. Mid-intro reload: no replay
// ===========================================================================
{
  const scope = 'mid-intro-reload'
  const { context, page, errors } = await fresh()
  try {
    await page.goto(BASE, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.intro.is-caption', { timeout: 2500 })
    const before = await page.evaluate(() => ({
      session: sessionStorage.getItem('renocon:intro'),
      intro: Boolean(document.querySelector('.intro')),
    }))
    check(scope, 'intro running and session flag already set mid-intro', before.intro && before.session === '1', before)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(1900)
    const log = await getLog(page)
    const state = await settledState(page)
    results.functional.midIntroReload = { before, log, state, errors }
    check(scope, 'loader does not replay after mid-intro reload', log.mount == null && !state.introPresent, { mount: log.mount, introPresent: state.introPresent })
    check(scope, 'html clean after mid-intro reload', state.htmlClass.trim() === '' && !state.hasPending && !state.hasReveal, state.htmlClass)
    check(scope, 'hero visible and root not inert', parseFloat(state.titleOpacity) >= 0.99 && parseFloat(state.wordOpacity) >= 0.99 && state.rootInert === false, { titleOpacity: state.titleOpacity, wordOpacity: state.wordOpacity, inert: state.rootInert })
    check(scope, 'no errors', errors.console.length === 0 && errors.page.length === 0 && errors.request.length === 0, errors)
  } catch (err) {
    check(scope, 'mid-intro-reload block completed without exception', false, String(err?.stack || err))
  } finally {
    await context.close()
  }
}

// ===========================================================================
// 4a. Internal navigation after loader + back home
// ===========================================================================
{
  const scope = 'internal-nav'
  const { context, page, errors } = await fresh()
  try {
    await page.goto(BASE, { waitUntil: 'domcontentloaded' })
    await waitSettled(page)
    await page.waitForTimeout(400)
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
    check(scope, 'About page rendered after transition', about.path === '/about' && about.h1 === 'Spaces shaped by experience. Crafted with purpose.' && !about.transitionLayer && !about.intro && !about.rootInert, about)

    await page.evaluate(() => history.back())
    await page.waitForFunction(() => location.pathname === '/', null, { timeout: 5000 })
    await page.waitForFunction(
      () => {
        const title = document.querySelector('.hero__title')
        const word = document.querySelector('.hero__word')
        return (
          !document.querySelector('.page-transition') &&
          title &&
          word &&
          parseFloat(getComputedStyle(title).opacity) >= 0.99 &&
          parseFloat(getComputedStyle(word).opacity) >= 0.99
        )
      },
      null,
      { timeout: 5000 },
    )
    await page.waitForTimeout(200)
    const home = await settledState(page)
    const log = await getLog(page)
    results.functional.internalNav = { during, about, home, log, errors }
    check(scope, 'back home via history: no loader replay', log.mountCount === 1 && home.introPresent === false, { mountCount: log.mountCount, mount: log.mount, introPresent: home.introPresent })
    check(scope, 'back home renders correctly with hero visible', home.path === '/' && home.h1 === 'Spaces crafted with purpose.' && parseFloat(home.titleOpacity) >= 0.99 && parseFloat(home.wordOpacity) >= 0.99 && home.rootInert === false, { path: home.path, h1: home.h1, titleOpacity: home.titleOpacity, wordOpacity: home.wordOpacity, rootInert: home.rootInert })
    check(scope, 'html clean after round trip', home.htmlClass.trim() === '' && !home.hasPending && !home.hasReveal, home.htmlClass)
    check(scope, 'no errors', errors.console.length === 0 && errors.page.length === 0 && errors.request.length === 0, errors)
  } catch (err) {
    check(scope, 'internal-nav block completed without exception', false, String(err?.stack || err))
  } finally {
    await context.close()
  }
}

// ===========================================================================
// 4b. Internal navigation during the reveal handoff
// ===========================================================================
{
  const scope = 'nav-during-reveal'
  const { context, page, errors } = await fresh()
  try {
    await page.goto(BASE, { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => document.documentElement.classList.contains('intro-reveal'), null, { timeout: 3000 })
    await page.locator('.site-header__nav a[href$="about"]').click({ timeout: 3000 })
    await page.waitForURL((url) => url.pathname === '/about', { timeout: 8000 })
    await page.waitForTimeout(1500)
    const about = await page.evaluate(() => ({
      path: location.pathname,
      h1: document.querySelector('h1')?.innerText.replace(/\s+/g, ' ').trim(),
      intro: Boolean(document.querySelector('.intro')),
      htmlClass: document.documentElement.className,
      rootInert: document.getElementById('root').inert,
      transitionLayer: Boolean(document.querySelector('.page-transition')),
    }))
    const log = await getLog(page)
    check(scope, 'nav during reveal reaches About with Habito transition', about.path === '/about' && about.h1 === 'Spaces shaped by experience. Crafted with purpose.' && !about.intro && !about.rootInert && !about.transitionLayer, about)
    check(scope, 'no second loader mount and no stuck html classes', log.mountCount === 1 && about.htmlClass.trim() === '', { mountCount: log.mountCount, mount: log.mount, htmlClass: about.htmlClass })
    await page.evaluate(() => history.back())
    await page.waitForFunction(() => location.pathname === '/', null, { timeout: 5000 })
    await page.waitForFunction(
      () => {
        const title = document.querySelector('.hero__title')
        const word = document.querySelector('.hero__word')
        return (
          !document.querySelector('.page-transition') &&
          title &&
          word &&
          parseFloat(getComputedStyle(title).opacity) >= 0.99 &&
          parseFloat(getComputedStyle(word).opacity) >= 0.99
        )
      },
      null,
      { timeout: 5000 },
    )
    await page.waitForTimeout(200)
    const home = await settledState(page)
    results.functional.navDuringReveal = { about, home, log, errors }
    check(scope, 'back home after reveal-nav: hero visible, no loader', home.introPresent === false && home.h1 === 'Spaces crafted with purpose.' && parseFloat(home.titleOpacity) >= 0.99 && parseFloat(home.wordOpacity) >= 0.99 && home.rootInert === false, { h1: home.h1, titleOpacity: home.titleOpacity, wordOpacity: home.wordOpacity, rootInert: home.rootInert })
    check(scope, 'html clean after return', home.htmlClass.trim() === '' && !home.hasPending && !home.hasReveal, home.htmlClass)
    check(scope, 'no errors', errors.console.length === 0 && errors.page.length === 0 && errors.request.length === 0, errors)
  } catch (err) {
    check(scope, 'nav-during-reveal block completed without exception', false, String(err?.stack || err))
  } finally {
    await context.close()
  }
}

// ===========================================================================
// 5. Direct routes + deep-link hash: no loader, content intact
// ===========================================================================
{
  const scope = 'direct-routes'
  const routeData = {}
  for (const route of ['/about', '/services', '/projects', '/contact']) {
    const { context, page, errors } = await fresh()
    try {
      await page.goto(BASE + route.slice(1), { waitUntil: 'domcontentloaded' })
      await page.waitForTimeout(900)
      const log = await getLog(page)
      const info = await page.evaluate(() => {
        const root = document.getElementById('root')
        const h1 = document.querySelector('h1')
        return {
          path: location.pathname,
          intro: Boolean(document.querySelector('.intro')),
          htmlClass: document.documentElement.className,
          pending: document.documentElement.classList.contains('intro-pending'),
          rootInert: root.inert,
          rootAriaHidden: root.getAttribute('aria-hidden'),
          h1: h1?.innerText.replace(/\s+/g, ' ').trim(),
          h1Opacity: h1 ? getComputedStyle(h1).opacity : null,
          session: (() => {
            try {
              return sessionStorage.getItem('renocon:intro')
            } catch {
              return 'blocked'
            }
          })(),
        }
      })
      let contact = null
      if (route === '/contact') {
        contact = await page.evaluate(() => ({
          inputs: document.querySelectorAll('form input, form textarea, form select').length,
          submit: document.querySelectorAll('form button[type="submit"], form button:not([type])').length,
          text: document.body.innerText.replace(/\s+/g, ' ').slice(0, 220),
        }))
      }
      routeData[route] = { log, info, contact, errors }
      check(scope, `${route}: no loader and no intro-pending`, log.mount == null && !info.intro && !info.pending && info.htmlClass.trim() === '', { mount: log.mount, intro: info.intro, pending: info.pending, htmlClass: info.htmlClass })
      check(scope, `${route}: root not inert, h1 visible`, info.rootInert === false && info.rootAriaHidden == null && Boolean(info.h1) && parseFloat(info.h1Opacity) >= 0.99, { inert: info.rootInert, ariaHidden: info.rootAriaHidden, h1: info.h1, h1Opacity: info.h1Opacity })
      if (route === '/contact') {
        check(scope, '/contact form content intact', contact.inputs >= 3 && contact.submit >= 1, contact)
      }
      check(scope, `${route}: no errors`, errors.console.length === 0 && errors.page.length === 0 && errors.request.length === 0, errors)
    } catch (err) {
      check(scope, `${route}: block completed without exception`, false, String(err?.stack || err))
    } finally {
      await context.close()
    }
  }
  // Deep-link hash on home skips the loader
  {
    const { context, page, errors } = await fresh()
    try {
      await page.goto(BASE + '#projects', { waitUntil: 'domcontentloaded' })
      await page.waitForTimeout(1100)
      const log = await getLog(page)
      const info = await page.evaluate(() => ({
        intro: Boolean(document.querySelector('.intro')),
        pending: document.documentElement.classList.contains('intro-pending'),
        htmlClass: document.documentElement.className,
        hash: location.hash,
        projectsTop: Math.round(document.getElementById('projects').getBoundingClientRect().top),
      }))
      routeData['/#projects'] = { log, info, errors }
      check(scope, '/#projects deep link: no loader, scrolls to section', log.mount == null && !info.intro && !info.pending && info.hash === '#projects' && info.projectsTop >= 50 && info.projectsTop <= 160, info)
      check(scope, '/#projects: no errors', errors.console.length === 0 && errors.page.length === 0 && errors.request.length === 0, errors)
    } catch (err) {
      check(scope, '/#projects: block completed without exception', false, String(err?.stack || err))
    } finally {
      await context.close()
    }
  }
  results.functional.directRoutes = routeData
}

// ===========================================================================
// 6a. Reduced motion fresh context
// ===========================================================================
{
  const scope = 'reduced-motion'
  const { context, page, errors } = await fresh({ reducedMotion: 'reduce' })
  try {
    await page.goto(BASE, { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(180)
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
        titleRect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom },
        titleAnimDuration: getComputedStyle(title).animationDuration,
        h1: title.innerText.replace(/\s+/g, ' ').trim(),
        session: (() => {
          try {
            return sessionStorage.getItem('renocon:intro')
          } catch {
            return 'blocked'
          }
        })(),
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: innerWidth,
        vh: innerHeight,
      }
    })
    results.functional.reducedMotion = { log, info, errors }
    check(scope, 'fresh reduced-motion: no loader, no intro-pending', log.mount == null && !info.intro && !info.pending && !info.reveal && info.htmlClass.trim() === '', { mount: log.mount, intro: info.intro, pending: info.pending, reveal: info.reveal, htmlClass: info.htmlClass })
    check(scope, 'fresh reduced-motion: h1 immediately visible, no delayed entrance', parseFloat(info.titleOpacity) >= 0.99 && parseFloat(info.wordOpacity) >= 0.99 && info.rootInert === false && info.titleRect.top >= 0 && info.titleRect.bottom <= info.vh, info)
    check(scope, 'fresh reduced-motion: session flag not consumed', info.session == null, info.session)
    check(scope, 'fresh reduced-motion: no overflow, no errors', info.scrollWidth <= info.innerWidth && errors.console.length === 0 && errors.page.length === 0 && errors.request.length === 0, { scrollWidth: info.scrollWidth, innerWidth: info.innerWidth, errors })
  } catch (err) {
    check(scope, 'reduced-motion fresh block completed without exception', false, String(err?.stack || err))
  } finally {
    await context.close()
  }
}

// 6b. Toggle reduced motion mid-intro
{
  const scope = 'reduced-motion-toggle'
  const { context, page, errors } = await fresh()
  try {
    await page.goto(BASE, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.intro.is-caption', { timeout: 2500 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.waitForTimeout(500)
    const log = await getLog(page)
    const state = await settledState(page)
    results.functional.reducedMotionToggle = { log, state, errors }
    check(scope, 'toggling reduced motion mid-intro aborts loader', !state.introPresent && state.htmlClass.trim() === '' && !state.hasPending && !state.hasReveal, { introPresent: state.introPresent, htmlClass: state.htmlClass })
    check(scope, 'abort unlocks root and settles hero', state.rootInert === false && state.rootAriaHidden == null && state.heroClass?.includes('intro-done') && parseFloat(state.titleOpacity) >= 0.99 && parseFloat(state.wordOpacity) >= 0.99, { inert: state.rootInert, ariaHidden: state.rootAriaHidden, heroClass: state.heroClass, titleOpacity: state.titleOpacity, wordOpacity: state.wordOpacity })
    check(scope, 'no errors after mid-intro abort', errors.console.length === 0 && errors.page.length === 0 && errors.request.length === 0, errors)
  } catch (err) {
    check(scope, 'reduced-motion-toggle block completed without exception', false, String(err?.stack || err))
  } finally {
    await context.close()
  }
}

// ===========================================================================
// 7. Popstate mid-intro
// ===========================================================================
{
  const scope = 'popstate-mid-intro'
  const { context, page, errors } = await fresh()
  try {
    await page.goto(BASE, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.intro.is-caption', { timeout: 2500 })
    await page.evaluate(() => history.pushState({ renoconPage: 'about' }, '', '/about'))
    await page.evaluate(() => history.back())
    await page.waitForFunction(() => location.pathname === '/', null, { timeout: 4000 })
    await page.waitForTimeout(450)
    const log = await getLog(page)
    const state = await settledState(page)
    check(scope, 'popstate mid-intro aborts loader cleanly', !state.introPresent && state.htmlClass.trim() === '' && !state.hasPending && !state.hasReveal, { introPresent: state.introPresent, htmlClass: state.htmlClass })
    check(scope, 'hero visible and not stuck hidden after popstate', state.rootInert === false && state.heroClass?.includes('intro-done') && parseFloat(state.titleOpacity) >= 0.99 && parseFloat(state.wordOpacity) >= 0.99 && state.path === '/', { inert: state.rootInert, heroClass: state.heroClass, titleOpacity: state.titleOpacity, wordOpacity: state.wordOpacity, path: state.path })
    // Forward to /about should use page transition, not loader.
    await page.evaluate(() => history.forward())
    await page.waitForFunction(() => location.pathname === '/about', null, { timeout: 4000 })
    await page.waitForTimeout(1300)
    const about = await page.evaluate(() => ({
      path: location.pathname,
      h1: document.querySelector('h1')?.innerText.replace(/\s+/g, ' ').trim(),
      intro: Boolean(document.querySelector('.intro')),
      htmlClass: document.documentElement.className,
      rootInert: document.getElementById('root').inert,
    }))
    results.functional.popstateMidIntro = { log, state, about, errors }
    check(scope, 'forward to /about after abort renders About without loader', about.path === '/about' && about.h1 === 'Spaces shaped by experience. Crafted with purpose.' && !about.intro && !about.rootInert && about.htmlClass.trim() === '', about)
    check(scope, 'no errors', errors.console.length === 0 && errors.page.length === 0 && errors.request.length === 0, errors)
  } catch (err) {
    check(scope, 'popstate-mid-intro block completed without exception', false, String(err?.stack || err))
  } finally {
    await context.close()
  }
}

// ===========================================================================
// 8. Scroll lock during loader
// ===========================================================================
{
  const scope = 'scroll-lock'
  const { context, page, errors } = await fresh()
  try {
    await page.goto(BASE, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.intro.is-caption', { timeout: 2500 })
    await page.mouse.move(700, 450)
    await page.mouse.wheel(0, 600)
    await page.keyboard.press('PageDown')
    await page.keyboard.press('Space')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('End')
    const synthetic = await page.evaluate(() => {
      const fire = (type, Ctor, init) => {
        const ev = new Ctor(type, { bubbles: true, cancelable: true, ...init })
        const notCancelled = document.dispatchEvent(ev)
        return ev.defaultPrevented || !notCancelled
      }
      return {
        wheel: fire('wheel', WheelEvent, { deltaY: 200 }),
        touchmove: fire('touchmove', Event, {}),
        keydown: fire('keydown', KeyboardEvent, { key: 'PageDown' }),
      }
    })
    await page.waitForTimeout(250)
    const during = await page.evaluate(() => ({
      scrollY: window.scrollY,
      introStillRunning: Boolean(document.querySelector('.intro')),
    }))
    check(scope, 'wheel/key/touch do not scroll page during loader', during.introStillRunning && during.scrollY === 0 && synthetic.wheel && synthetic.touchmove && synthetic.keydown, { during, synthetic })
    await waitSettled(page)
    await page.mouse.move(700, 450)
    await page.mouse.wheel(0, 700)
    await page.waitForTimeout(700)
    const after = await page.evaluate(() => ({ scrollY: window.scrollY }))
    check(scope, 'scroll works again after loader settles', after.scrollY > 0, after)
    results.functional.scrollLock = { during, synthetic, after, errors }
    check(scope, 'no errors', errors.console.length === 0 && errors.page.length === 0 && errors.request.length === 0, errors)
  } catch (err) {
    check(scope, 'scroll-lock block completed without exception', false, String(err?.stack || err))
  } finally {
    await context.close()
  }
}

// ===========================================================================
// 8b. Touch scroll lock on mobile (paused clock keeps loader in caption phase)
// ===========================================================================
{
  const scope = 'scroll-lock-touch'
  const context = await browser.newContext({
    viewport: { width: 393, height: 852 },
    deviceScaleFactor: 1,
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'no-preference',
  })
  const page = await context.newPage()
  const errors = { console: [], page: [], request: [] }
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.console.push(msg.text())
  })
  page.on('pageerror', (err) => errors.page.push(String(err)))
  page.on('requestfailed', (req) => errors.request.push(`FAILED ${req.url()} :: ${req.failure()?.errorText}`))
  page.on('response', (res) => {
    if (res.status() >= 400) errors.request.push(`${res.status()} ${res.url()}`)
  })
  try {
    await page.clock.install({ time: new Date('2026-12-22T10:00:00') })
    await page.clock.pauseAt(new Date('2026-12-22T10:00:01'))
    await page.goto(BASE, { waitUntil: 'domcontentloaded' })
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(200)
    await page.clock.runFor(220)
    const before = await page.evaluate(() => ({
      introClass: document.querySelector('.intro')?.className,
      scrollY: window.scrollY,
    }))
    const client = await context.newCDPSession(page)
    const drag = async (fromY, toY) => {
      const send = (type, y) =>
        client.send('Input.dispatchTouchEvent', {
          type,
          touchPoints: type === 'touchEnd' ? [] : [{ x: 196, y, id: 1 }],
        })
      await send('touchStart', fromY)
      for (let y = fromY - 30; y >= toY; y -= 30) await send('touchMove', y)
      await send('touchEnd', toY)
    }
    await drag(620, 200)
    await page.waitForTimeout(250)
    const during = await page.evaluate(() => ({
      scrollY: window.scrollY,
      intro: Boolean(document.querySelector('.intro')),
      introClass: document.querySelector('.intro')?.className,
    }))
    check(scope, 'touch drag does not scroll page during loader', during.intro && during.introClass.includes('is-caption') && during.scrollY === 0, { before, during })
    await page.clock.runFor(2200)
    await page.waitForTimeout(300)
    const settled = await page.evaluate(() => ({
      intro: Boolean(document.querySelector('.intro')),
      htmlClass: document.documentElement.className,
      rootInert: document.getElementById('root').inert,
      scrollY: window.scrollY,
    }))
    await drag(620, 200)
    await page.waitForTimeout(900)
    const after = await page.evaluate(() => ({ scrollY: window.scrollY }))
    check(scope, 'loader settled then touch scroll works', !settled.intro && settled.htmlClass.trim() === '' && settled.rootInert === false && after.scrollY > 0, { settled, after })
    check(scope, 'no errors', errors.console.length === 0 && errors.page.length === 0 && errors.request.length === 0, errors)
    results.functional.scrollLockTouch = { before, during, settled, after, errors }
  } catch (err) {
    check(scope, 'scroll-lock-touch block completed without exception', false, String(err?.stack || err))
  } finally {
    await context.close()
  }
}

// ===========================================================================
// 9. Viewport matrix — deterministic paused-clock captures + metrics
// ===========================================================================
const VIEWPORTS = [
  { w: 1920, h: 1080 },
  { w: 1440, h: 900 },
  { w: 1280, h: 800 },
  { w: 1024, h: 768 },
  { w: 834, h: 1112 },
  { w: 393, h: 852 },
  { w: 375, h: 812 },
  { w: 360, h: 800 },
  { w: 320, h: 700 },
]
const KEY_WIDTHS = new Set([1440, 1024, 834, 393, 360])

async function freeze(page, ms) {
  await page.waitForTimeout(50)
  await page.evaluate((target) => {
    window.__frozenAnimations ||= new WeakSet()
    for (const anim of document.getAnimations()) {
      try {
        if (window.__frozenAnimations.has(anim)) {
          anim.finish()
          continue
        }
        const end = anim.effect?.getComputedTiming?.().endTime
        const t = typeof end === 'number' && Number.isFinite(end) ? Math.min(target, end) : target
        anim.pause()
        anim.currentTime = t
        window.__frozenAnimations.add(anim)
      } catch {
        // ignore animations that cannot be controlled
      }
    }
  }, ms)
}

async function advanceUntil(page, predicate, max = 2200, step = 20) {
  let elapsed = 0
  while (elapsed <= max) {
    if (await page.evaluate(predicate)) return true
    await page.clock.runFor(step)
    elapsed += step
  }
  return false
}

async function shot(page, name) {
  const path = `${OUT}/${name}`
  await page.screenshot({ path })
  results.screenshots.push(name)
  return name
}

for (const { w, h } of VIEWPORTS) {
  const scope = `viewport-${w}x${h}`
  const context = await browser.newContext({
    viewport: { width: w, height: h },
    deviceScaleFactor: 1,
    reducedMotion: 'no-preference',
  })
  const page = await context.newPage()
  const errors = { console: [], page: [], request: [] }
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.console.push(msg.text())
  })
  page.on('pageerror', (err) => errors.page.push(String(err)))
  page.on('requestfailed', (req) => errors.request.push(`FAILED ${req.url()} :: ${req.failure()?.errorText}`))
  page.on('response', (res) => {
    if (res.status() >= 400) errors.request.push(`${res.status()} ${res.url()}`)
  })
  try {
    await page.clock.install({ time: new Date('2026-12-22T10:00:00') })
    await page.clock.pauseAt(new Date('2026-12-22T10:00:01'))
    await page.goto(BASE, { waitUntil: 'domcontentloaded' })
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(250)

    const initial = await page.evaluate(() => {
      const mark = document.querySelector('.intro__mark')
      const paren = document.querySelector('.intro__paren')
      const heroTitle = document.querySelector('.hero__title')
      const word = document.querySelector('.hero__word')
      const bg = document.querySelector('.hero__bg img')
      const r = (sel) => {
        const el = document.querySelector(sel)
        if (!el) return null
        const b = el.getBoundingClientRect()
        return { left: b.left, top: b.top, right: b.right, bottom: b.bottom, width: b.width, height: b.height }
      }
      return {
        vw: innerWidth,
        vh: innerHeight,
        docScrollWidth: document.documentElement.scrollWidth,
        bodyScrollWidth: document.body.scrollWidth,
        intro: r('.intro'),
        stage: r('.intro__stage'),
        plate: r('.intro__plate'),
        mark: r('.intro__mark'),
        slot: r('.intro__slot'),
        chip: r('.intro__chip'),
        markFontSize: mark ? getComputedStyle(mark).fontSize : null,
        markColor: mark ? getComputedStyle(mark).color : null,
        parenColor: paren ? getComputedStyle(paren).color : null,
        plateBg: document.querySelector('.intro__plate') ? getComputedStyle(document.querySelector('.intro__plate')).backgroundColor : null,
        heroTitle: heroTitle ? (() => { const b = heroTitle.getBoundingClientRect(); return { left: b.left, top: b.top, width: b.width, height: b.height } })() : null,
        heroWord: word ? (() => { const b = word.getBoundingClientRect(); return { left: b.left, top: b.top, width: b.width, height: b.height } })() : null,
        heroTitleOpacity: heroTitle ? getComputedStyle(heroTitle).opacity : null,
        heroImgOpacity: bg ? getComputedStyle(bg).opacity : null,
        htmlClass: document.documentElement.className,
        rootInert: document.getElementById('root').inert,
        session: sessionStorage.getItem('renocon:intro'),
      }
    })
    const vp = { initial, errors }

    check(scope, 'intro covers full viewport', initial.intro && initial.intro.left <= 0.5 && initial.intro.top <= 0.5 && initial.intro.right >= initial.vw - 0.5 && initial.intro.bottom >= initial.vh - 0.5, initial.intro)
    check(scope, 'mark/plate/stage fit within viewport', initial.mark && initial.mark.left >= 0 && initial.mark.right <= initial.vw && initial.mark.top >= 0 && initial.mark.bottom <= initial.vh && initial.plate.left >= 0 && initial.plate.right <= initial.vw && initial.stage.left >= -0.5 && initial.stage.right <= initial.vw + 0.5, { mark: initial.mark, plate: initial.plate, stage: initial.stage, vw: initial.vw, vh: initial.vh })
    check(scope, 'no horizontal overflow during intro', initial.docScrollWidth <= initial.vw && initial.bodyScrollWidth <= initial.vw, { doc: initial.docScrollWidth, body: initial.bodyScrollWidth, vw: initial.vw })
    check(scope, 'root inert + session flag + pending class', initial.rootInert === true && initial.session === '1' && initial.htmlClass.includes('intro-pending'), { inert: initial.rootInert, session: initial.session, htmlClass: initial.htmlClass })
    check(scope, 'brand red parens + cream plate visible', initial.parenColor === 'rgb(229, 50, 44)' && initial.plateBg === 'rgb(242, 236, 225)', { parenColor: initial.parenColor, plateBg: initial.plateBg })
    await shot(page, `loader-${w}-01-initial.png`)

    // Caption phase
    const gotCaption = await advanceUntil(page, () => document.querySelector('.intro')?.classList.contains('is-caption'))
    await freeze(page, 220)
    const caption = await page.evaluate(() => {
      const r = (sel) => {
        const el = document.querySelector(sel)
        if (!el) return null
        const b = el.getBoundingClientRect()
        return { left: b.left, top: b.top, right: b.right, bottom: b.bottom, width: b.width, height: b.height, scrollWidth: el.scrollWidth, clientWidth: el.clientWidth, scrollHeight: el.scrollHeight, clientHeight: el.clientHeight }
      }
      const cap = document.querySelector('.intro__caption')
      return {
        introClass: document.querySelector('.intro')?.className,
        slot: r('.intro__slot'),
        caption: r('.intro__caption'),
        captionOpacity: cap ? getComputedStyle(cap).opacity : null,
        captionFontSize: cap ? getComputedStyle(cap).fontSize : null,
        captionText: cap?.innerText.replace(/\s+/g, ' ').trim(),
        captionLines: document.querySelectorAll('.intro__caption-line, .intro__caption-serif').length,
        captionDotColor: document.querySelector('.intro__caption-dot') ? getComputedStyle(document.querySelector('.intro__caption-dot')).color : null,
        mark: r('.intro__mark'),
        vw: innerWidth,
        vh: innerHeight,
      }
    })
    vp.caption = caption
    check(scope, 'caption phase reached and visible', gotCaption && caption.captionOpacity != null && parseFloat(caption.captionOpacity) >= 0.95 && /^spaces crafted with purpose\.$/i.test((caption.captionText || '').trim()), { gotCaption, opacity: caption.captionOpacity, text: caption.captionText })
    check(scope, 'caption not clipped by slot and legible (font-size >= 7px)', caption.caption && caption.slot && caption.caption.left >= caption.slot.left - 0.75 && caption.caption.right <= caption.slot.right + 0.75 && caption.caption.top >= caption.slot.top - 0.75 && caption.caption.bottom <= caption.slot.bottom + 0.75 && parseFloat(caption.captionFontSize) >= 7 && caption.captionLines === 2, { slot: caption.slot, caption: caption.caption, fontSize: caption.captionFontSize, lines: caption.captionLines })
    check(scope, 'mark fits viewport during caption', caption.mark && caption.mark.left >= 0 && caption.mark.right <= caption.vw, caption.mark)
    check(scope, 'burgundy caption period visible', caption.captionDotColor === 'rgb(122, 31, 26)', caption.captionDotColor)
    await shot(page, `loader-${w}-02-caption.png`)

    // Curtain rise (mid)
    const gotRising = await advanceUntil(page, () => document.querySelector('.intro')?.classList.contains('is-rising'))
    await freeze(page, 300)
    const mid = await page.evaluate(() => {
      const r = (sel) => {
        const el = document.querySelector(sel)
        if (!el) return null
        const b = el.getBoundingClientRect()
        return { left: b.left, top: b.top, right: b.right, bottom: b.bottom, width: b.width, height: b.height }
      }
      return {
        introClass: document.querySelector('.intro')?.className,
        curtain: r('.intro__curtain'),
        photoTransform: document.querySelector('.intro__photo img') ? getComputedStyle(document.querySelector('.intro__photo img')).transform : null,
        vh: innerHeight,
      }
    })
    vp.mid = mid
    check(scope, 'curtain rise captured mid-flight', gotRising && mid.introClass.includes('is-rising') && mid.curtain && mid.curtain.top > 0 && mid.curtain.top < mid.vh, { gotRising, introClass: mid.introClass, curtainTop: mid.curtain?.top, vh: mid.vh })
    await shot(page, `loader-${w}-02-mid.png`)

    // Unlock / scrim (plate opens full-bleed)
    const gotUnlock = await advanceUntil(page, () => document.querySelector('.intro')?.classList.contains('is-unlocking'))
    await freeze(page, 170)
    const unlock = await page.evaluate(() => ({
      introClass: document.querySelector('.intro')?.className,
      stageClip: document.querySelector('.intro__stage') ? getComputedStyle(document.querySelector('.intro__stage')).clipPath : null,
      markTop: document.querySelector('.intro__mark')?.getBoundingClientRect().top,
      vh: innerHeight,
    }))
    vp.unlock = unlock
    check(scope, 'plate unlocking (clip-path opening)', gotUnlock && unlock.introClass.includes('is-unlocking'), unlock)
    const gotScrim = await advanceUntil(page, () => document.querySelector('.intro')?.classList.contains('is-scrim'))
    await freeze(page, 260)
    const scrim = await page.evaluate(() => ({
      introClass: document.querySelector('.intro')?.className,
      scrimOpacity: document.querySelector('.intro__scrim') ? getComputedStyle(document.querySelector('.intro__scrim')).opacity : null,
      stageClip: document.querySelector('.intro__stage') ? getComputedStyle(document.querySelector('.intro__stage')).clipPath : null,
      photoRect: (() => {
        const el = document.querySelector('.intro__photo img')
        if (!el) return null
        const b = el.getBoundingClientRect()
        return { left: b.left, top: b.top, right: b.right, bottom: b.bottom }
      })(),
      vw: innerWidth,
      vh: innerHeight,
    }))
    vp.scrim = scrim
    check(scope, 'scrim phase full-bleed over viewport', gotScrim && parseFloat(scrim.scrimOpacity) >= 0.95 && scrim.photoRect && scrim.photoRect.left <= 0.5 && scrim.photoRect.top <= 0.5 && scrim.photoRect.right >= scrim.vw - 0.5 && scrim.photoRect.bottom >= scrim.vh - 0.5, scrim)
    await shot(page, `loader-${w}-03-transition.png`)

    // Leaving handoff
    const gotLeaving = await advanceUntil(page, () => document.querySelector('.intro')?.classList.contains('is-leaving'))
    await freeze(page, 110)
    const leaving = await page.evaluate(() => ({
      introClass: document.querySelector('.intro')?.className,
      introOpacity: document.querySelector('.intro') ? getComputedStyle(document.querySelector('.intro')).opacity : null,
      htmlClass: document.documentElement.className,
      heroTitleOpacity: document.querySelector('.hero__title') ? getComputedStyle(document.querySelector('.hero__title')).opacity : null,
      heroWordOpacity: document.querySelector('.hero__word') ? getComputedStyle(document.querySelector('.hero__word')).opacity : null,
      rootInert: document.getElementById('root').inert,
    }))
    vp.leaving = leaving
    check(scope, 'leaving handoff: intro-reveal active, root unlocked, hero UI emerging', gotLeaving && leaving.htmlClass.includes('intro-reveal') && leaving.rootInert === false && parseFloat(leaving.heroTitleOpacity) > 0 && parseFloat(leaving.introOpacity) > 0 && parseFloat(leaving.introOpacity) < 1, leaving)
    if (KEY_WIDTHS.has(w)) await shot(page, `loader-${w}-03b-leaving.png`)

    // Finish
    const finished = await advanceUntil(page, () => !document.querySelector('.intro') && document.documentElement.className.trim() === '' && document.querySelector('.hero')?.classList.contains('intro-done'), 3000, 30)
    // Let base header/reveal animations finish in real time.
    await page.waitForTimeout(900)
    const final = await page.evaluate(() => {
      const html = document.documentElement
      const root = document.getElementById('root')
      const hero = document.querySelector('.hero')
      const title = document.querySelector('.hero__title')
      const word = document.querySelector('.hero__word')
      const header = document.querySelector('.site-header--overlay')
      const cs = (el) => (el ? getComputedStyle(el) : null)
      const rb = (el) => {
        if (!el) return null
        const b = el.getBoundingClientRect()
        return { left: b.left, top: b.top, right: b.right, bottom: b.bottom, width: b.width, height: b.height }
      }
      return {
        htmlClass: html.className,
        intro: Boolean(document.querySelector('.intro')),
        rootInert: Boolean(root.inert),
        rootAriaHidden: root.getAttribute('aria-hidden'),
        heroClass: hero?.className,
        titleOpacity: cs(title)?.opacity,
        wordOpacity: cs(word)?.opacity,
        wordTransform: cs(word)?.transform,
        titleTransform: cs(title)?.transform,
        headerOpacity: cs(header)?.opacity,
        h1: document.querySelector('h1')?.innerText.replace(/\s+/g, ' ').trim(),
        titleRect: rb(title),
        wordRect: rb(word),
        wordmarkRect: rb(document.querySelector('.hero__wordmark')),
        headerRect: rb(header),
        vw: innerWidth,
        vh: innerHeight,
        scrollWidth: html.scrollWidth,
        bodyScrollWidth: document.body.scrollWidth,
        session: sessionStorage.getItem('renocon:intro'),
      }
    })
    vp.final = { ...final, finished }
    check(scope, 'settled: loader unmounted, classes clean, root unlocked, session set', finished && !final.intro && final.htmlClass.trim() === '' && final.rootInert === false && final.rootAriaHidden == null && final.session === '1', { finished, htmlClass: final.htmlClass, intro: final.intro, rootInert: final.rootInert, rootAriaHidden: final.rootAriaHidden, session: final.session })
    check(scope, 'settled hero visible at rest', final.heroClass?.includes('intro-done') && parseFloat(final.titleOpacity) >= 0.99 && parseFloat(final.wordOpacity) >= 0.99 && final.wordTransform === 'none' && final.titleTransform === 'none' && final.headerOpacity >= 0.99 && final.h1 === 'Spaces crafted with purpose.', { heroClass: final.heroClass, titleOpacity: final.titleOpacity, wordOpacity: final.wordOpacity, wordTransform: final.wordTransform, titleTransform: final.titleTransform, headerOpacity: final.headerOpacity, h1: final.h1 })
    check(scope, 'no horizontal overflow after settle', final.scrollWidth <= final.vw && final.bodyScrollWidth <= final.vw, { scrollWidth: final.scrollWidth, bodyScrollWidth: final.bodyScrollWidth, vw: final.vw })
    // .hero__word carries an intentional optical negative margin (~1% of vw)
    // so the ink meets both edges; the containing box must fit exactly.
    const heroWordFits =
      final.wordRect &&
      final.wordRect.left >= -final.vw * 0.015 &&
      final.wordRect.right <= final.vw + 1 &&
      final.wordRect.top >= -1 &&
      final.wordRect.bottom <= final.vh + 1.5 &&
      final.wordmarkRect &&
      final.wordmarkRect.left >= -0.5 &&
      final.wordmarkRect.right <= final.vw + 0.5
    check(scope, 'hero wordmark fits viewport edge-to-edge without clipping', heroWordFits && final.wordRect.width >= final.vw * 0.97, { wordRect: final.wordRect, wordmarkRect: final.wordmarkRect, vw: final.vw })
    const titleFits = final.titleRect && final.titleRect.left >= 0 && final.titleRect.right <= final.vw && final.titleRect.top >= 0 && final.titleRect.bottom <= final.vh
    check(scope, 'hero h1 fits within viewport', titleFits, final.titleRect)
    const drift = (a, b) => (a && b ? Math.max(Math.abs(a.left - b.left), Math.abs(a.top - b.top), Math.abs(a.width - b.width), Math.abs(a.height - b.height)) : null)
    const titleDrift = drift(initial.heroTitle, final.titleRect)
    const wordDrift = drift(initial.heroWord, final.wordRect)
    vp.drift = { titleDrift, wordDrift }
    check(scope, 'hero geometry stable through loader (no layout shift)', titleDrift != null && wordDrift != null && titleDrift <= 1.5 && wordDrift <= 1.5, { titleDrift, wordDrift, initialTitle: initial.heroTitle, finalTitle: final.titleRect, initialWord: initial.heroWord, finalWord: final.wordRect })
    check(scope, 'no errors', errors.console.length === 0 && errors.page.length === 0 && errors.request.length === 0, errors)
    await shot(page, `loader-${w}-04-hero.png`)

    results.viewports[`${w}x${h}`] = vp
  } catch (err) {
    check(scope, 'viewport block completed without exception', false, String(err?.stack || err))
    results.viewports[`${w}x${h}`] = { error: String(err?.stack || err), errors }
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
fs.writeFileSync(`${OUT}/loader-qa-results.json`, JSON.stringify(results, null, 2))
console.log('\nSUMMARY', JSON.stringify(results.summary, null, 2))
process.exitCode = failures ? 1 : 0
