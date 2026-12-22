// QA for the Projects gallery loader minimum-visible-duration change.
//   PLAYWRIGHT_MODULE=/home/isaac/moiteagirls/node_modules/playwright/index.mjs \
//     BASE_URL=http://localhost:5173/ node scripts/qa/projects-loader-qa.mjs
//
// Checks:
//   1. Fast-settle (warm server): loader still visible >= 700ms before dismiss.
//   2. Slow images: loader holds until the batch settles (min already elapsed).
//   3. Session-skip: second visit in the same session shows no loader.
//   4. Reduced motion: loader still appears, still gated the same way, no errors.
//   5. Fresh loading screenshots at 1440 and 393 widths (images throttled so
//      the loader is on screen): screenshots/projects-{1440,393}-loader-min700.png
import { mkdirSync } from 'node:fs'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')

const BASE = process.env.BASE_URL || 'http://localhost:5173/'
const MIN_VISIBLE_MS = 700
const browser = await chromium.launch()

let failures = 0
function check(name, pass, detail) {
  const status = pass ? 'ok  ' : 'FAIL'
  if (!pass) failures += 1
  console.log(`${status} ${name}${detail !== undefined ? ' :: ' + JSON.stringify(detail) : ''}`)
  return pass
}

// Instrument the loader lifecycle in the page: mount time, data-dismissing
// time and unmount time, all relative to navigation start.
//
// Timestamps are captured synchronously inside the DOM mutation hooks
// (appendChild/insertBefore/setAttribute/removeChild), i.e. within React's own
// commit task. A MutationObserver-based scan would record `mount` only after
// the whole commit task finishes — with 74 gallery items rendering that can
// lag tens of ms and understate the measured hold time. The observer/poll
// remain purely as fallbacks to fill any slot the hooks miss.
function instrument() {
  const log = (window.__loaderLog = { mount: null, dismissing: null, unmount: null })
  const now = () => Math.round(performance.now())
  const isLoader = (n) => n instanceof Element && n.classList && n.classList.contains('projects-page__loader')

  const origAppend = Node.prototype.appendChild
  const origInsert = Node.prototype.insertBefore
  const origRemove = Node.prototype.removeChild
  Node.prototype.appendChild = function appended(n) {
    const r = origAppend.call(this, n)
    if (log.mount == null && isLoader(n)) log.mount = now()
    return r
  }
  Node.prototype.insertBefore = function inserted(n) {
    const r = origInsert.call(this, n)
    if (log.mount == null && isLoader(n)) log.mount = now()
    return r
  }
  Node.prototype.removeChild = function removed(n) {
    const r = origRemove.call(this, n)
    if (log.unmount == null && log.mount != null && isLoader(n)) log.unmount = now()
    return r
  }
  const origSetAttr = Element.prototype.setAttribute
  Element.prototype.setAttribute = function setAttribute(name, value) {
    if (log.dismissing == null && name === 'data-dismissing' && isLoader(this)) log.dismissing = now()
    return origSetAttr.call(this, name, value)
  }

  const scan = () => {
    const loader = document.querySelector('.projects-page__loader')
    if (loader) {
      if (log.mount == null) log.mount = now()
      if (loader.hasAttribute('data-dismissing') && log.dismissing == null) log.dismissing = now()
    } else if (log.mount != null && log.unmount == null && log.dismissing != null) {
      log.unmount = now()
    }
  }
  new MutationObserver(scan).observe(document, {
    attributes: true,
    attributeFilter: ['data-dismissing'],
    childList: true,
    subtree: true,
  })
  const poll = setInterval(() => {
    scan()
    if (log.unmount != null) clearInterval(poll)
  }, 30)
  scan()
}

async function newPage(options = {}) {
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'no-preference',
    ...options,
  })
  const page = await ctx.newPage()
  const errors = { console: [], page: [], request: [] }
  page.on('console', (m) => m.type() === 'error' && errors.console.push(m.text()))
  page.on('pageerror', (e) => errors.page.push(String(e)))
  page.on('requestfailed', (r) => errors.request.push(`FAILED ${r.url()} :: ${r.failure()?.errorText}`))
  await page.addInitScript(instrument)
  return { ctx, page, errors }
}

// ---- 1. Fast settle: min-visible dominates --------------------------------
{
  const { ctx, page, errors } = await newPage()
  await page.goto(BASE + 'projects', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => window.__loaderLog?.unmount != null, null, { timeout: 10000 })
  const log = await page.evaluate(() => window.__loaderLog)
  const hold = log.dismissing - log.mount
  console.log(`\n[1] fast settle: mount ${log.mount} -> dismissing ${log.dismissing} -> unmount ${log.unmount}`)
  check('1 loader visible >= 700ms before dismiss', hold >= MIN_VISIBLE_MS, { hold })
  check('1 session flag written', await page.evaluate(() => sessionStorage.getItem('renocon:projects:ready')) === '1')
  check('1 no errors', errors.page.length === 0 && errors.console.length === 0, errors)
  await ctx.close()
}

// ---- 2. Slow images: batch-settle dominates over the minimum --------------
{
  const { ctx, page, errors } = await newPage()
  await page.route('**/images/**', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1600))
    await route.continue()
  })
  await page.goto(BASE + 'projects', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => window.__loaderLog?.unmount != null, null, { timeout: 15000 })
  const log = await page.evaluate(() => window.__loaderLog)
  const hold = log.dismissing - log.mount
  console.log(`\n[2] slow images: mount ${log.mount} -> dismissing ${log.dismissing} -> unmount ${log.unmount}`)
  check('2 loader held past the minimum (settle-gated)', hold >= MIN_VISIBLE_MS, { hold })
  check('2 no errors', errors.page.length === 0 && errors.console.length === 0, errors)
  await ctx.close()
}

// ---- 3. Session-skip: revisit within the session shows no loader -----------
{
  const { ctx, page, errors } = await newPage()
  await page.goto(BASE + 'projects', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => window.__loaderLog?.unmount != null, null, { timeout: 10000 })
  await page.goto(BASE + 'projects', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(400)
  const state = await page.evaluate(() => ({
    loader: Boolean(document.querySelector('.projects-page__loader')),
    mount: window.__loaderLog?.mount ?? null,
    items: document.querySelectorAll('.masonry__item').length,
  }))
  console.log(`\n[3] revisit: ${JSON.stringify(state)}`)
  check('3 revisit shows no loader', !state.loader && state.mount == null, state)
  check('3 gallery rendered', state.items > 0, state)
  check('3 no errors', errors.page.length === 0 && errors.console.length === 0, errors)
  await ctx.close()
}

// ---- 4. Reduced motion: loader appears, lifecycle intact, no errors --------
{
  const { ctx, page, errors } = await newPage({ reducedMotion: 'reduce' })
  await page.goto(BASE + 'projects', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => window.__loaderLog?.unmount != null, null, { timeout: 10000 })
  const log = await page.evaluate(() => window.__loaderLog)
  const hold = log.dismissing - log.mount
  console.log(`\n[4] reduced motion: mount ${log.mount} -> dismissing ${log.dismissing} -> unmount ${log.unmount}`)
  check('4 loader appeared and dismissed', log.mount != null && log.unmount != null, log)
  // Synchronous timestamps now, so the only slack is ±1ms of Math.round on
  // the two clock readings.
  check('4 min-visible still honoured (instant fade, no animation)', hold >= MIN_VISIBLE_MS - 2, { hold })
  check('4 no errors', errors.page.length === 0 && errors.console.length === 0, errors)
  await ctx.close()
}

// ---- 5. Fresh loading screenshots (desktop + mobile) -----------------------
{
  mkdirSync('screenshots', { recursive: true })
  for (const [label, viewport] of [
    ['1440', { width: 1440, height: 900 }],
    ['393', { width: 393, height: 852 }],
  ]) {
    const { ctx, page, errors } = await newPage({ viewport })
    // Hold images back so the loader is unambiguously on screen.
    await page.route('**/images/**', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 2600))
      await route.continue()
    })
    await page.goto(BASE + 'projects', { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.projects-page__loader', { timeout: 5000 })
    await page.waitForTimeout(350) // let the breathing indicator settle into frame
    const file = `screenshots/projects-${label}-loader-min700.png`
    await page.screenshot({ path: file })
    console.log(`\n[5] captured ${file}`)
    check(`5 ${label}: loader visible during capture`, await page.evaluate(() => Boolean(document.querySelector('.projects-page__loader'))))
    check(`5 ${label}: no errors`, errors.page.length === 0 && errors.console.length === 0, errors)
    await ctx.close()
  }
}

await browser.close()
console.log(`\n=== projects-loader-qa: ${failures === 0 ? 'ALL PASS' : failures + ' FAILURE(S)'} ===`)
process.exit(failures === 0 ? 0 : 1)
