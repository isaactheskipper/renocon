const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
import fs from 'node:fs'

const BASE = process.env.BASE_URL || 'http://localhost:4173/'
const OUT = new URL('../../screenshots/', import.meta.url).pathname
fs.mkdirSync(OUT, { recursive: true })

const viewports = [
  { name: 'desktop-1440', width: 1440, height: 900 },
  { name: 'tablet-834', width: 834, height: 1112 },
  { name: 'mobile-390', width: 390, height: 844 },
]

const browser = await chromium.launch()
const report = {}

async function scrollThroughReveals(page) {
  const count = await page.locator('[data-reveal]').count()
  for (let i = 0; i < count; i++) {
    await page.locator('[data-reveal]').nth(i).evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    await page.waitForTimeout(180)
  }
  await page.waitForTimeout(700)
}

for (const vp of viewports) {
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: 1,
    reducedMotion: 'no-preference',
  })
  const page = await context.newPage()
  const consoleErrors = []
  const pageErrors = []
  const failedRequests = []
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text())
  })
  page.on('pageerror', (err) => pageErrors.push(String(err)))
  page.on('requestfailed', (req) => failedRequests.push(`${req.url()} :: ${req.failure()?.errorText}`))
  page.on('response', (res) => {
    if (res.status() >= 400) failedRequests.push(`${res.status()} ${res.url()}`)
  })

  await page.goto(BASE, { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(2400)

  await page.screenshot({ path: `${OUT}/${vp.name}-hero.png` })

  await scrollThroughReveals(page)

  const stats = await page.evaluate(() => {
    const imgs = Array.from(document.querySelectorAll('img'))
    const pending = Array.from(document.querySelectorAll('[data-reveal]')).filter(
      (el) => !el.classList.contains('is-inview'),
    )
    return {
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      scrollHeight: document.documentElement.scrollHeight,
      imgCount: imgs.length,
      brokenImgs: imgs.filter((i) => i.complete && i.naturalWidth === 0).map((i) => i.currentSrc || i.src),
      unrevealed: pending.map((el) => `${el.tagName}.${el.className}`),
      h1: document.querySelector('h1')?.innerText.replace(/\s+/g, ' '),
      h2s: Array.from(document.querySelectorAll('h2')).map((h) => h.innerText.replace(/\s+/g, ' ')),
      sections: Array.from(document.querySelectorAll('main > section, footer')).map((s) => ({
        id: s.id,
        top: Math.round(s.getBoundingClientRect().top + window.scrollY),
        height: Math.round(s.getBoundingClientRect().height),
      })),
      fonts: {
        fraunces: document.fonts.check('16px Fraunces'),
        frauncesItalic: document.fonts.check('italic 16px Fraunces'),
        dmSans: document.fonts.check('16px "DM Sans"'),
      },
    }
  })

  // Section viewport captures (instant scroll, revealed state)
  const sections = ['top', 'about', 'projects', 'services', 'craft', 'contact']
  for (const id of sections) {
    await page.evaluate((sid) => {
      const el = document.getElementById(sid)
      if (!el) return
      const y = sid === 'top' ? 0 : el.getBoundingClientRect().top + window.scrollY - 78
      window.scrollTo({ top: Math.max(0, y), behavior: 'instant' })
    }, id)
    await page.waitForTimeout(450)
    await page.screenshot({ path: `${OUT}/${vp.name}-${id}.png` })
  }

  // Full page in final revealed state (scroll to top first so sticky header sits at top)
  await page.evaluate(() => {
    document.querySelectorAll('[data-reveal]').forEach((el) => el.classList.add('is-inview'))
    window.scrollTo({ top: 0, behavior: 'instant' })
  })
  await page.waitForTimeout(900)
  await page.screenshot({ path: `${OUT}/${vp.name}-full.png`, fullPage: true })

  report[vp.name] = { ...stats, consoleErrors, pageErrors, failedRequests }
  await context.close()
}

// Reduced motion pass (desktop)
{
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
  })
  const page = await context.newPage()
  await page.goto(BASE, { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(600)
  const rm = await page.evaluate(() => {
    const all = Array.from(document.querySelectorAll('[data-reveal]'))
    return {
      total: all.length,
      hidden: all.filter((el) => {
        const cs = getComputedStyle(el)
        return parseFloat(cs.opacity) < 0.99 || cs.visibility === 'hidden'
      }).length,
      unrevealedButVisible: all.filter((el) => !el.classList.contains('is-inview')).length,
      heroTitleVisible: parseFloat(getComputedStyle(document.querySelector('.hero__line-inner')).opacity) > 0.99,
      smoothScroll: getComputedStyle(document.documentElement).scrollBehavior,
      transitionDurationSample: getComputedStyle(document.querySelector('.gallery__slide')).transitionDuration,
    }
  })
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await page.waitForTimeout(400)
  await page.screenshot({ path: `${OUT}/desktop-1440-reduced-motion-footer.png` })
  report['reduced-motion'] = rm
  await context.close()
}

fs.writeFileSync(`${OUT}/qa-results.json`, JSON.stringify(report, null, 2))
const summary = Object.fromEntries(
  Object.entries(report).map(([k, v]) => [
    k,
    k === 'reduced-motion'
      ? v
      : {
          scrollWidth: v.scrollWidth,
          innerWidth: v.innerWidth,
          scrollHeight: v.scrollHeight,
          broken: v.brokenImgs.length,
          unrevealed: v.unrevealed,
          fonts: v.fonts,
          errors: [...v.consoleErrors, ...v.pageErrors, ...v.failedRequests],
        },
  ]),
)
console.log(JSON.stringify(summary, null, 2))
await browser.close()
