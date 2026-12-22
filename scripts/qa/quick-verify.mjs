// Quick empirical verification of the B1/B2/B3 fixes.
//   PLAYWRIGHT_MODULE=/home/isaac/moiteagirls/node_modules/playwright/index.mjs \
//     node scripts/qa/quick-verify.mjs
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')

const BASE = process.env.BASE_URL || 'http://localhost:4173/'
const browser = await chromium.launch()

function instrument() {
  const log = (window.__introLog = { t0: performance.now(), mount: null, unmount: null, mountCount: 0 })
  const now = () => Math.round(performance.now() - log.t0)
  let seen = false
  const record = () => {
    const intro = document.querySelector('.intro')
    if (intro && !seen) { seen = true; log.mount = now(); log.mountCount += 1 }
    if (!intro && seen && log.unmount == null) log.unmount = now()
  }
  new MutationObserver(record).observe(document, { attributes: true, attributeFilter: ['class'], childList: true, subtree: true })
  record()
}

let failures = 0
function check(name, pass, detail) {
  const status = pass ? 'ok  ' : 'FAIL'
  if (!pass) failures += 1
  console.log(`${status} ${name}${detail !== undefined ? ' :: ' + JSON.stringify(detail) : ''}`)
  return pass
}

// ---- B1: loader duration ~3500ms, phases in order, hero settles ----
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'no-preference' })
  const page = await ctx.newPage()
  const errors = { console: [], page: [], request: [] }
  page.on('console', (m) => m.type() === 'error' && errors.console.push(m.text()))
  page.on('pageerror', (e) => errors.page.push(String(e)))
  page.on('requestfailed', (r) => errors.request.push(`FAILED ${r.url()} :: ${r.failure()?.errorText}`))
  page.on('response', (r) => r.status() >= 400 && errors.request.push(`${r.status()} ${r.url()}`))
  await page.addInitScript(instrument)
  await page.goto(BASE, { waitUntil: 'domcontentloaded' })
  // Wait for the loader to fully settle (unmount + hero intro-done).
  await page.waitForFunction(
    () => {
      const hero = document.querySelector('.hero')
      return !document.querySelector('.intro') && (!hero || hero.classList.contains('intro-done'))
    },
    null,
    { timeout: 12000 },
  )
  await page.waitForTimeout(400)
  const log = await page.evaluate(() => window.__introLog)
  const state = await page.evaluate(() => {
    const title = document.querySelector('.hero__title')
    const word = document.querySelector('.hero__word')
    const hero = document.querySelector('.hero')
    return {
      titleOpacity: title ? getComputedStyle(title).opacity : null,
      wordOpacity: word ? getComputedStyle(word).opacity : null,
      heroClass: hero?.className ?? null,
      htmlClass: document.documentElement.className,
      session: (() => { try { return sessionStorage.getItem('renocon:intro') } catch { return 'blocked' } })(),
    }
  })
  const duration = log.unmount != null && log.mount != null ? log.unmount - log.mount : null
  console.log(`\n[B1] measured loader duration: ${duration} ms (mount ${log.mount} -> unmount ${log.unmount})`)
  check('B1 loader visible >= 3400ms', duration != null && duration >= 3400, { duration })
  check('B1 loader not immediate (< 1000ms would be the bug)', duration != null && duration >= 1000, { duration })
  check('B1 hero settled (intro-done, opacity >= 0.99)', state.heroClass?.includes('intro-done') && parseFloat(state.titleOpacity) >= 0.99 && parseFloat(state.wordOpacity) >= 0.99, state)
  check('B1 html clean after settle', state.htmlClass.trim() === '', state.htmlClass)
  check('B1 session flag set', state.session === '1', state.session)
  check('B1 no console/page/request errors', errors.console.length === 0 && errors.page.length === 0 && errors.request.length === 0, errors)
  await ctx.close()
}

// ---- B1: reduced motion skips loader, no delay ----
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  await page.addInitScript(instrument)
  await page.goto(BASE, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(250)
  const log = await page.evaluate(() => window.__introLog)
  const state = await page.evaluate(() => {
    const title = document.querySelector('.hero__title')
    return {
      intro: Boolean(document.querySelector('.intro')),
      pending: document.documentElement.classList.contains('intro-pending'),
      titleOpacity: title ? getComputedStyle(title).opacity : null,
      session: (() => { try { return sessionStorage.getItem('renocon:intro') } catch { return 'blocked' } })(),
    }
  })
  check('B1 reduced-motion: no loader', !state.intro && log.mount == null, state)
  check('B1 reduced-motion: hero immediately visible', parseFloat(state.titleOpacity) >= 0.99, state)
  check('B1 reduced-motion: session NOT consumed', state.session == null, state.session)
  await ctx.close()
}

// ---- B2+B3: /projects renders without errors, masonry appears ----
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'no-preference' })
  const page = await ctx.newPage()
  const errors = { console: [], page: [], request: [] }
  page.on('console', (m) => m.type() === 'error' && errors.console.push(m.text()))
  page.on('pageerror', (e) => errors.page.push(String(e)))
  page.on('requestfailed', (r) => errors.request.push(`FAILED ${r.url()} :: ${r.failure()?.errorText}`))
  page.on('response', (r) => r.status() >= 400 && errors.request.push(`${r.status()} ${r.url()}`))
  await page.goto(BASE + 'projects', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1500)
  const info = await page.evaluate(() => {
    const h1 = document.querySelector('h1')
    const items = document.querySelectorAll('.masonry__item')
    const loader = document.querySelector('.projects-page__loader')
    const imgs = document.querySelectorAll('.masonry__item img')
    return {
      h1: h1?.innerText.replace(/\s+/g, ' ').trim() ?? null,
      masonryCount: items.length,
      loaderPresent: Boolean(loader),
      imgCount: imgs.length,
      firstImgLoading: imgs[0]?.getAttribute('loading') ?? null,
      lastImgLoading: imgs[imgs.length - 1]?.getAttribute('loading') ?? null,
      bodyText: document.body.innerText.replace(/\s+/g, ' ').slice(0, 120),
    }
  })
  console.log(`\n[B2+B3] /projects info: ${JSON.stringify(info, null, 2)}`)
  check('B2+B3 /projects: no ReferenceError / page errors', errors.page.length === 0, errors.page)
  check('B2+B3 /projects: no console errors', errors.console.length === 0, errors.console)
  check('B2+B3 /projects: h1 "Projects" present', info.h1 === 'Projects', info.h1)
  check('B2+B3 /projects: masonry items appear (>0)', info.masonryCount > 0, { masonryCount: info.masonryCount })
  check('B2+B3 /projects: images rendered', info.imgCount > 0, { imgCount: info.imgCount })
  check('B2+B3 /projects: first image eager', info.firstImgLoading === 'eager', info.firstImgLoading)
  check('B2+B3 /projects: last image lazy (below-fold)', info.lastImgLoading === 'lazy', info.lastImgLoading)
  check('B2+B3 /projects: no failed requests', errors.request.length === 0, errors.request)
  await ctx.close()
}

await browser.close()
console.log(`\n=== quick-verify: ${failures === 0 ? 'ALL PASS' : failures + ' FAILURE(S)'} ===`)
process.exit(failures === 0 ? 0 : 1)
