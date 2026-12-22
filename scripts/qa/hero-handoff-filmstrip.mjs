// Hero handoff filmstrip — deterministic beat screenshots of the transition.
// Each shot records the measured in-page time (ms relative to the intro exit)
// so the visual evidence lines up with the numeric timeline.
//   PLAYWRIGHT_MODULE=... BASE_URL=http://localhost:4173/ \
//     node scripts/qa/hero-handoff-filmstrip.mjs
import fs from 'node:fs'
import path from 'node:path'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')

const BASE = process.env.BASE_URL || 'http://localhost:4173/'
const OUT = new URL('../../screenshots/hero-handoff/', import.meta.url).pathname
fs.mkdirSync(OUT, { recursive: true })

const VIEWPORTS = [
  { name: 'desktop-1440x900', w: 1440, h: 900 },
  { name: 'tablet-834x1112', w: 834, h: 1112 },
  { name: 'mobile-393x852', w: 393, h: 852 },
]

const report = {}

for (const vp of VIEWPORTS) {
  const browser = await chromium.launch()
  const context = await browser.newContext({
    viewport: { width: vp.w, height: vp.h },
    deviceScaleFactor: 1,
  })

  // Timeline markers installed before page scripts.
  await context.addInitScript(() => {
    window.__introMountAt = null
    window.__exitAt = null
    window.__unmountAt = null
    ;(function watch() {
      const h = document.documentElement
      if (!h) {
        requestAnimationFrame(watch)
        return
      }
      const intro = document.querySelector('.intro')
      if (intro && window.__introMountAt == null) window.__introMountAt = performance.now()
      if (h.classList.contains('intro-reveal') && window.__exitAt == null) {
        window.__exitAt = performance.now()
      }
      if (window.__exitAt != null && !intro && window.__unmountAt == null) {
        window.__unmountAt = performance.now()
      }
      requestAnimationFrame(watch)
    })()
  })

  const page = await context.newPage()
  await page.goto(BASE, { waitUntil: 'commit' })
  await page.waitForSelector('.intro', { timeout: 10000 })

  const shots = []
  const take = async (label) => {
    const t = await page.evaluate(() => ({
      now: Math.round(performance.now()),
      exit: window.__exitAt,
      unmount: window.__unmountAt,
    }))
    const file = path.join(
      OUT,
      `${vp.name}-filmstrip-${String(shots.length + 1).padStart(2, '0')}-${label}.png`,
    )
    await page.screenshot({ path: file })
    shots.push({
      label,
      file: path.basename(file),
      atMs: t.now,
      relExitMs: t.exit != null ? t.now - t.exit : null,
      relUnmountMs: t.unmount != null ? t.now - t.unmount : null,
    })
  }

  // 1. Loader held shortly before the scheduled exit (mount + ~3300ms).
  await page
    .waitForFunction(() => window.__introMountAt != null && performance.now() > window.__introMountAt + 2900, null, {
      timeout: 8000,
      polling: 'raf',
    })
    .catch(() => {})
  await take('loader-hold')

  // 2. Exit detected (intro-reveal applied) — shot as fast as possible after.
  await page.waitForFunction(() => window.__exitAt != null, null, { timeout: 8000, polling: 'raf' })
  await take('exit')

  // 3. Loader unmounted.
  await page.waitForFunction(() => window.__unmountAt != null, null, { timeout: 8000, polling: 'raf' })
  await take('unmount')

  // 4. ~exit+550 (in-flight entrance tail).
  await page.waitForFunction(
    () => window.__exitAt != null && performance.now() > window.__exitAt + 550,
    null,
    { timeout: 8000, polling: 'raf' },
  )
  await take('exit+550')

  // 5. Settled: every hero element fully opaque.
  await page.waitForFunction(
    () => {
      const els = [
        document.querySelector('.hero__title'),
        document.querySelector('.hero__intro > p'),
        document.querySelector('.hero__link'),
        document.querySelector('.hero__meta'),
        document.querySelector('.hero__word'),
      ]
      return els.every((el) => el && parseFloat(getComputedStyle(el).opacity) >= 0.999)
    },
    null,
    { timeout: 8000, polling: 'raf' },
  )
  await page.waitForTimeout(150)
  await take('settled')

  report[vp.name] = shots
  await browser.close()
}

console.log(JSON.stringify(report, null, 2))
fs.writeFileSync(path.join(OUT, 'filmstrip-report.json'), JSON.stringify(report, null, 2))