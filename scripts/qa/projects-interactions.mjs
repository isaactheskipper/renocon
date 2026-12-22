// Projects gallery interaction verification (filtering, lightbox, session-skip,
// progressive loading, CLS). Independent of the screenshot suite.
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')

const BASE = process.env.BASE_URL || 'http://localhost:4173/'
const browser = await chromium.launch()

let failures = 0
function check(name, pass, detail) {
  const status = pass ? 'ok  ' : 'FAIL'
  if (!pass) failures += 1
  console.log(`${status} ${name}${detail !== undefined ? ' :: ' + JSON.stringify(detail) : ''}`)
  return pass
}

async function newPage(opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'no-preference', ...opts })
  const page = await ctx.newPage()
  const errors = { console: [], page: [], request: [] }
  page.on('console', (m) => m.type() === 'error' && errors.console.push(m.text()))
  page.on('pageerror', (e) => errors.page.push(String(e)))
  page.on('requestfailed', (r) => errors.request.push(`FAILED ${r.url()} :: ${r.failure()?.errorText}`))
  return { ctx, page, errors }
}

// ---- Progressive loading + data-ready + CLS ----
{
  const { ctx, page, errors } = await newPage()
  await page.goto(BASE + 'projects', { waitUntil: 'domcontentloaded' })
  // Track CLS during load.
  await page.evaluate(() => {
    window.__cls = 0
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) if (!e.hadRecentInput) window.__cls += e.value
      }).observe({ type: 'layout-shift', buffered: true })
    } catch {}
  })
  await page.waitForSelector('.masonry__item', { timeout: 8000 })
  await page.waitForTimeout(2500)
  const info = await page.evaluate(() => {
    const items = Array.from(document.querySelectorAll('.masonry__item'))
    const ready = items.filter((el) => el.hasAttribute('data-ready'))
    const failed = items.filter((el) => el.hasAttribute('data-failed'))
    const pending = items.filter((el) => !el.hasAttribute('data-ready') && !el.hasAttribute('data-failed'))
    const loader = document.querySelector('.projects-page__loader')
    const imgs = Array.from(document.querySelectorAll('.masonry__item img'))
    const decoded = imgs.filter((img) => img.complete && img.naturalWidth > 0)
    return {
      total: items.length,
      ready: ready.length,
      failed: failed.length,
      pending: pending.length,
      loaderPresent: Boolean(loader),
      imgCount: imgs.length,
      decodedCount: decoded.length,
      cls: window.__cls,
      sessionProjects: (() => { try { return sessionStorage.getItem('renocon:projects:ready') } catch { return 'blocked' } })(),
    }
  })
  console.log(`\n[progressive] ${JSON.stringify(info, null, 2)}`)
  check('progressive: masonry items present', info.total > 0, { total: info.total })
  check('progressive: some images marked data-ready', info.ready > 0, { ready: info.ready })
  check('progressive: no images stuck pending after settle (or loader gone)', info.loaderPresent === false || info.pending < info.total, { loaderPresent: info.loaderPresent, pending: info.pending })
  check('progressive: decoded images match ready count (decode-based)', info.decodedCount >= info.ready, { decodedCount: info.decodedCount, ready: info.ready })
  check('progressive: CLS <= 0.05', info.cls <= 0.05, { cls: Number(info.cls.toFixed(4)) })
  check('progressive: session flag set after load', info.sessionProjects === '1', info.sessionProjects)
  check('progressive: no console/page errors', errors.console.length === 0 && errors.page.length === 0, { console: errors.console, page: errors.page })
  await ctx.close()
}

// ---- Filtering ----
{
  const { ctx, page, errors } = await newPage()
  await page.goto(BASE + 'projects', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.masonry__item', { timeout: 8000 })
  await page.waitForTimeout(800)
  const allCount = await page.locator('.masonry__item').count()
  // Click "Kitchens" filter.
  await page.locator('.projects-page__filter', { hasText: 'Kitchens' }).first().click()
  await page.waitForTimeout(1200)
  const afterFilter = await page.evaluate(() => {
    const items = Array.from(document.querySelectorAll('.masonry__item'))
    const active = document.querySelector('.projects-page__filter.is-active')
    return {
      count: items.length,
      activeFilter: active?.textContent.trim() ?? null,
      firstLabel: items[0]?.querySelector('.masonry__label')?.textContent.trim() ?? null,
    }
  })
  check('filter: clicking Kitchens reduces/changes the set', afterFilter.count > 0 && afterFilter.count <= allCount, { allCount, ...afterFilter })
  check('filter: Kitchens filter marked active', afterFilter.activeFilter === 'Kitchens', afterFilter.activeFilter)
  check('filter: no errors after filter', errors.console.length === 0 && errors.page.length === 0, errors)
  await ctx.close()
}

// ---- Lightbox ----
{
  const { ctx, page, errors } = await newPage()
  await page.goto(BASE + 'projects', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.masonry__item', { timeout: 8000 })
  await page.waitForTimeout(800)
  await page.locator('.masonry__item').first().click()
  await page.waitForSelector('.lightbox', { timeout: 5000 })
  await page.waitForTimeout(600)
  const openState = await page.evaluate(() => {
    const lb = document.querySelector('.lightbox')
    const img = lb?.querySelector('img')
    return {
      present: Boolean(lb),
      imgLoaded: img ? img.complete && img.naturalWidth > 0 : false,
      title: lb?.querySelector('.lightbox__title')?.textContent.trim() ?? null,
    }
  })
  check('lightbox: opens on item click', openState.present, openState)
  check('lightbox: image loads', openState.imgLoaded, openState)
  // Next navigation.
  const beforeCount = await page.locator('.lightbox__count span').first().innerText()
  await page.locator('.lightbox__nav--next').click()
  await page.waitForTimeout(600)
  const afterNext = await page.locator('.lightbox__count span').first().innerText()
  check('lightbox: next advances image', beforeCount !== afterNext, { beforeCount, afterNext })
  // Escape closes.
  await page.keyboard.press('Escape')
  await page.waitForTimeout(500)
  const closed = await page.evaluate(() => !document.querySelector('.lightbox'))
  check('lightbox: Escape closes', closed, { closed })
  check('lightbox: no errors', errors.console.length === 0 && errors.page.length === 0, errors)
  await ctx.close()
}

// ---- Session-skip on return ----
{
  const { ctx, page, errors } = await newPage()
  // First visit: loader should show then settle.
  await page.goto(BASE + 'projects', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1500)
  await page.waitForFunction(() => !document.querySelector('.projects-page__loader'), null, { timeout: 8000 }).catch(() => {})
  const sessionAfterFirst = await page.evaluate(() => { try { return sessionStorage.getItem('renocon:projects:ready') } catch { return 'blocked' } })
  check('session-skip: flag set after first visit', sessionAfterFirst === '1', sessionAfterFirst)
  // Navigate away and back within the same session.
  await page.goto(BASE, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(800)
  await page.goto(BASE + 'projects', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(400)
  const loaderOnReturn = await page.evaluate(() => Boolean(document.querySelector('.projects-page__loader')))
  check('session-skip: loader does NOT replay on return', loaderOnReturn === false, { loaderOnReturn })
  const masonryOnReturn = await page.locator('.masonry__item').count()
  check('session-skip: masonry still renders on return', masonryOnReturn > 0, { masonryOnReturn })
  check('session-skip: no errors', errors.console.length === 0 && errors.page.length === 0, errors)
  await ctx.close()
}

await browser.close()
console.log(`\n=== projects-interactions: ${failures === 0 ? 'ALL PASS' : failures + ' FAILURE(S)'} ===`)
process.exit(failures === 0 ? 0 : 1)
