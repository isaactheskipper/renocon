// Hero handoff full verification — CLS, reload-mid-intro, page-transition smoke,
// beat screenshots and a short transition recording per viewport.
//   PLAYWRIGHT_MODULE=/home/isaac/moiteagirls/node_modules/playwright/index.mjs \
//     BASE_URL=http://localhost:4173/ node scripts/qa/hero-handoff-verify.mjs
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')

const BASE = process.env.BASE_URL || 'http://localhost:4173/'
const OUT = new URL('../../screenshots/hero-handoff/', import.meta.url).pathname
fs.mkdirSync(OUT, { recursive: true })

const VIEWPORTS = [
  { tag: 'final-desktop', w: 1440, h: 900, name: 'desktop-1440x900' },
  { tag: 'final-tablet', w: 834, h: 1112, name: 'tablet-834x1112' },
  { tag: 'final-mobile', w: 393, h: 852, name: 'mobile-393x852' },
]

// Beats to extract from the screencast (ms relative to intro exit / unmount).
const BEATS = [
  ['exit-150', (s) => s.exit - 150],
  ['exit+0', (s) => s.exit],
  ['exit+90', (s) => s.exit + 90],
  ['exit+190', (s) => s.exit + 190],
  ['exit+300', (s) => s.exit + 300],
  ['exit+500', (s) => s.exit + 500],
  ['settled+1200', (s) => s.exit + 1200],
]

const report = {}

for (const vp of VIEWPORTS) {
  const browser = await chromium.launch()
  const context = await browser.newContext({
    viewport: { width: vp.w, height: vp.h },
    deviceScaleFactor: 1,
  })

  // CLS observer + exit/unmount markers installed before page scripts.
  await context.addInitScript(() => {
    window.__cls = 0
    window.__shifts = []
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (!entry.hadRecentInput) {
          window.__cls += entry.value
          window.__shifts.push({
            value: entry.value,
            sources: (entry.sources || []).map((s) => s.node?.className || s.node?.nodeName || '?').slice(0, 4),
          })
        }
      }
    }).observe({ type: 'layout-shift', buffered: true })

    window.__marks = {}
    ;(function watch() {
      const h = document.documentElement
      if (!h) {
        requestAnimationFrame(watch) // init runs at document-start; <html> may not exist yet
        return
      }
      if (h.classList.contains('intro-reveal') && window.__marks.exit == null) {
        window.__marks.exit = Math.round(performance.now())
      }
      if (
        window.__marks.exit != null &&
        !document.querySelector('.intro') &&
        window.__marks.unmount == null
      ) {
        window.__marks.unmount = Math.round(performance.now())
        return
      }
      requestAnimationFrame(watch)
    })()
  })

  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })

  // Screencast for the recording.
  const frames = []
  let navEpoch = null
  const client = await context.newCDPSession(page)
  client.on('Page.screencastFrame', async ({ data, sessionId }) => {
    frames.push({ t: Date.now(), data })
    try {
      await client.send('Page.screencastFrameAck', { sessionId })
    } catch {}
  })
  await client.send('Page.startScreencast', { format: 'png', everyNthFrame: 1 })

  navEpoch = Date.now()
  await page.goto(BASE, { waitUntil: 'commit' })
  await page.waitForTimeout(6500)

  const cls = await page.evaluate(() => ({
    cls: window.__cls,
    shifts: window.__shifts,
    marks: window.__marks,
  }))
  await page.screenshot({ path: path.join(OUT, `${vp.name}-settled.png`) })

  // Reload mid-session: the intro must not replay (session flag) and the hero
  // must be visible via the normal (untouched) base entrance.
  await page.reload({ waitUntil: 'commit' })
  await page.waitForTimeout(400)
  const reloadState = await page.evaluate(() => ({
    introPresent: Boolean(document.querySelector('.intro')),
    pending: document.documentElement.classList.contains('intro-pending'),
    titleOpacity: getComputedStyle(document.querySelector('.hero__title')).opacity,
  }))
  await page.waitForTimeout(2200)
  const reloadSettled = await page.evaluate(() => ({
    titleOpacity: getComputedStyle(document.querySelector('.hero__title')).opacity,
    wordOpacity: getComputedStyle(document.querySelector('.hero__word')).opacity,
  }))

  // Page-transition smoke: internal nav to /about must work with no intro
  // classes leaked onto the document.
  await page.goto(BASE, { waitUntil: 'commit' })
  await page.waitForTimeout(600)
  const headerLink = page.locator('.site-header a[href*="about"]').first()
  let aboutState = { skipped: true }
  try {
    // Narrow viewports hide the header nav behind the menu toggle; the mobile
    // menu renders outside <header>, so target its links separately.
    if (!(await headerLink.isVisible().catch(() => false))) {
      await page.locator('.menu-toggle').click({ timeout: 3000 })
      await page.waitForTimeout(450)
    }
    const aboutLink = (await headerLink.isVisible().catch(() => false))
      ? headerLink
      : page.locator('.mobile-menu__nav a[href*="about"]').first()
    await aboutLink.click({ timeout: 3000 })
    await page.waitForTimeout(1600)
    aboutState = await page.evaluate(() => ({
      path: location.pathname,
      introPresent: Boolean(document.querySelector('.intro')),
      revealClass: document.documentElement.classList.contains('intro-reveal'),
      pendingClass: document.documentElement.classList.contains('intro-pending'),
      h1: document.querySelector('h1')?.textContent?.trim().slice(0, 60) ?? null,
    }))
  } catch (e) {
    aboutState = { error: String(e).slice(0, 120) }
  }

  report[vp.name] = {
    cls: Math.round(cls.cls * 10000) / 10000,
    shiftCount: cls.shifts.length,
    shifts: cls.shifts.slice(0, 5),
    reloadMidSession: { ...reloadState, ...reloadSettled },
    aboutNav: aboutState,
    pageErrors: errors.slice(0, 5),
  }

  // --- Beat extraction + recording from this run's screencast --------------
  if (frames.length) {
    const dir = path.join(OUT, `${vp.name}-frames`)
    fs.rmSync(dir, { recursive: true, force: true })
    fs.mkdirSync(dir, { recursive: true })
    const manifest = []
    frames.forEach((f, i) => {
      const name = `f${String(i).padStart(4, '0')}.png`
      fs.writeFileSync(path.join(dir, name), Buffer.from(f.data, 'base64'))
      manifest.push({ file: name, pageT: f.t - navEpoch })
    })
    fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest))
    const beats = { exit: cls.marks.exit, unmount: cls.marks.unmount }
    const picked = {}
    for (const [label, at] of BEATS) {
      const target = at(beats)
      let best = null
      for (const f of manifest) {
        const d = Math.abs(f.pageT - target)
        if (!best || d < best.d) best = { ...f, d }
      }
      if (best) {
        fs.copyFileSync(
          path.join(dir, best.file),
          path.join(OUT, `${vp.name}-beat-${label}.png`),
        )
        picked[label] = { file: best.file, offsetMs: best.pageT - target }
      }
    }
    report[vp.name].beats = picked

    // Short recording: exit-500ms → exit+1700ms, real frame cadence.
    const clipDir = path.join(OUT, `${vp.name}-clip`)
    fs.rmSync(clipDir, { recursive: true, force: true })
    fs.mkdirSync(clipDir, { recursive: true })
    const win = manifest.filter((f) => f.pageT >= beats.exit - 500 && f.pageT <= beats.exit + 1700)
    let concat = ''
    win.forEach((f, i) => {
      const next = win[i + 1]?.pageT ?? f.pageT + 40
      const dur = Math.min(0.2, Math.max(0.02, (next - f.pageT) / 1000))
      fs.copyFileSync(path.join(dir, f.file), path.join(clipDir, `f${String(i).padStart(4, '0')}.png`))
      concat += `file 'f${String(i).padStart(4, '0')}.png'\nduration ${dur.toFixed(3)}\n`
    })
    if (win.length) {
      concat += `file 'f${String(win.length - 1).padStart(4, '0')}.png'\n`
      fs.writeFileSync(path.join(clipDir, 'list.txt'), concat)
      try {
        execFileSync(
          'ffmpeg',
          [
            '-y', '-f', 'concat', '-safe', '0', '-i', path.join(clipDir, 'list.txt'),
            // h264 needs even dimensions (e.g. 393px-wide mobile viewports).
            '-vf', 'fps=30,scale=trunc(iw/2)*2:trunc(ih/2)*2',
            '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20',
            path.join(OUT, `${vp.name}-transition.mp4`),
          ],
          { stdio: 'pipe' },
        )
        report[vp.name].recording = `${vp.name}-transition.mp4 (${win.length} frames)`
      } catch (e) {
        report[vp.name].recording = `ffmpeg failed: ${String(e).slice(0, 120)}`
      }
    }
  }

  await browser.close()
}

console.log(JSON.stringify(report, null, 2))
fs.writeFileSync(path.join(OUT, 'verify-report.json'), JSON.stringify(report, null, 2))