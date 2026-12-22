// Hero handoff QA — measures the initial-loader → hero-reveal transition frame by frame.
//   PLAYWRIGHT_MODULE=/home/isaac/moiteagirls/node_modules/playwright/index.mjs \
//     node scripts/qa/hero-handoff-qa.mjs [--viewport 1440x900] [--record]
//
// Installs a requestAnimationFrame sampler before page scripts run and records
// computed opacity/transform/clip-path of the loader and every hero element,
// plus <html> / .intro class changes. Reports when the background photo vs the
// headline / supporting text / CTA become visible relative to the loader exit.
import fs from 'node:fs'
import path from 'node:path'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')

const BASE = process.env.BASE_URL || 'http://localhost:5173/'
const OUT = new URL('../../screenshots/hero-handoff/', import.meta.url).pathname
fs.mkdirSync(OUT, { recursive: true })

const args = process.argv.slice(2)
function argVal(name, fallback) {
  const i = args.indexOf(`--${name}`)
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback
}
const [W, H] = argVal('viewport', '1440x900').split('x').map(Number)
const RECORD = args.includes('--record')
const REDUCED = args.includes('--reduced')
const TAG = argVal('tag', `${W}x${H}`)

const browser = await chromium.launch()
const context = await browser.newContext({
  viewport: { width: W, height: H },
  deviceScaleFactor: 1,
  ...(REDUCED ? { reducedMotion: 'reduce' } : {}),
})

// Sampler installed before any page script: records every animation frame.
await context.addInitScript(() => {
  window.__samples = []
  window.__sampling = true
  const SEL = {
    intro: '.intro',
    bg: '.hero__bg img',
    title: '.hero__title',
    copy: '.hero__intro > p',
    cta: '.hero__link',
    copyParent: '.hero__intro',
    meta: '.hero__meta',
    word: '.hero__word',
    header: '.site-header--overlay',
  }
  const pick = (cs) => ({
    o: Math.round(parseFloat(cs.opacity) * 1000) / 1000,
    tr: cs.transform === 'none' ? '' : cs.transform,
    cp: cs.clipPath === 'none' ? '' : cs.clipPath,
  })
  function sample() {
    if (!window.__sampling) return
    const t = Math.round(performance.now())
    const row = { t, html: document.documentElement.className }
    for (const [k, s] of Object.entries(SEL)) {
      const el = document.querySelector(s)
      row[k] = el ? pick(getComputedStyle(el)) : null
    }
    const introEl = document.querySelector('.intro')
    row.introCls = introEl ? introEl.className : null
    window.__samples.push(row)
    requestAnimationFrame(sample)
  }
  requestAnimationFrame(sample)
})

const page = await context.newPage()

// Optional screencast recording of the whole load. Frame wall-clock times are
// mapped to page-time via navEpoch so transition beats can be extracted later.
const frames = []
let navEpoch = null
if (RECORD) {
  const client = await context.newCDPSession(page)
  client.on('Page.screencastFrame', async ({ data, sessionId }) => {
    frames.push({ t: Date.now(), data })
    try {
      await client.send('Page.screencastFrameAck', { sessionId })
    } catch {}
  })
  await client.send('Page.startScreencast', { format: 'png', everyNthFrame: 1 })
}

const t0 = Date.now()
navEpoch = Date.now()
await page.goto(BASE, { waitUntil: 'commit' })
await page.waitForTimeout(REDUCED ? 2500 : 6500) // loader ~3.5s + settle margin

const samples = await page.evaluate(() => {
  window.__sampling = false
  return window.__samples
})

if (RECORD) {
  const dir = path.join(OUT, `${TAG}-frames`)
  fs.mkdirSync(dir, { recursive: true })
  const start = frames.length ? frames[0].t : t0
  const manifest = []
  frames.forEach((f, i) => {
    const name = `f${String(i).padStart(4, '0')}-t${f.t - start}.png`
    fs.writeFileSync(path.join(dir, name), Buffer.from(f.data, 'base64'))
    // pageT ≈ wall ms since navigation start (navEpoch ≈ navigationStart)
    manifest.push({ file: name, pageT: f.t - navEpoch })
  })
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 1))
  console.log(`recorded ${frames.length} screencast frames → ${dir}`)
}

// --- Analysis ---------------------------------------------------------------

// Effective opacity = element × ancestors (what the user actually sees).
for (const r of samples) {
  const parent = r.copyParent ? r.copyParent.o : 1
  if (r.copy) r.copyEff = { o: r.copy.o * parent }
  if (r.cta) r.ctaEff = { o: r.cta.o * parent }
}

const num = (row, key) => (row[key] ? row[key].o : null)

// Key moments
const introRows = samples.filter((r) => r.intro !== null)
const firstRow = samples[0]
const leavingRow = samples.find((r) => r.introCls && r.introCls.includes('is-leaving'))
const lastIntroRow = introRows[introRows.length - 1]
const firstNoIntro = introRows.length
  ? samples.slice(samples.indexOf(lastIntroRow) + 1).find((r) => r.intro === null)
  : null

function firstAbove(key, threshold) {
  const row = samples.find((r) => num(r, key) !== null && num(r, key) >= threshold)
  return row ? row.t : null
}
function firstBelowAfter(key, threshold, afterT) {
  const row = samples.find((r) => r.t >= afterT && num(r, key) !== null && num(r, key) < threshold)
  return row ? row.t : null
}

const summary = {
  viewport: `${W}x${H}`,
  framesSampled: samples.length,
  firstFrameAt: firstRow?.t ?? null,
  htmlClassesFirstFrame: firstRow?.html ?? '',
  introMountedAt: introRows[0]?.t ?? null,
  introLeavingAt: leavingRow?.t ?? null,
  introUnmountedAt: firstNoIntro?.t ?? null,
  bg_visible_005: firstAbove('bg', 0.05),
  bg_visible_095: firstAbove('bg', 0.95),
  title_visible_005: firstAbove('title', 0.05),
  title_visible_050: firstAbove('title', 0.5),
  title_settled_095: firstAbove('title', 0.95),
  copy_visible_005: firstAbove('copyEff', 0.05),
  copy_settled_095: firstAbove('copyEff', 0.95),
  cta_visible_005: firstAbove('ctaEff', 0.05),
  cta_settled_095: firstAbove('ctaEff', 0.95),
  meta_visible_005: firstAbove('meta', 0.05),
  word_visible_005: firstAbove('word', 0.05),
  word_settled_095: firstAbove('word', 0.95),
  header_visible_005: firstAbove('header', 0.05),
}

// Opacity of each element in a window around the loader exit.
const exitT = leavingRow?.t ?? summary.introUnmountedAt
if (exitT != null) {
  summary.window = {}
  for (const dt of [-200, -100, 0, 80, 160, 240, 400, 600, 900]) {
    const row = samples.reduce((best, r) =>
      Math.abs(r.t - (exitT + dt)) < Math.abs((best?.t ?? 1e9) - (exitT + dt)) ? r : best,
    null)
    if (row) {
      summary.window[`exit${dt >= 0 ? '+' : ''}${dt}`] = {
        t: row.t,
        intro: row.introCls ? (row.introCls.includes('is-leaving') ? 'leaving' : 'held') : 'gone',
        bg: num(row, 'bg'),
        title: num(row, 'title'),
        copy: num(row, 'copyEff'),
        cta: num(row, 'ctaEff'),
        meta: num(row, 'meta'),
        word: num(row, 'word'),
        header: num(row, 'header'),
      }
    }
  }
}

// The critical question: after the loader has visually exited (fade complete or
// unmounted), how long until the headline is meaningfully visible? And was there
// a stretch where bg is opaque while title is still faint?
if (summary.introUnmountedAt != null) {
  const unmount = summary.introUnmountedAt
  summary.postExit = {}
  for (const key of ['bg', 'title', 'copyEff', 'ctaEff', 'meta', 'word']) {
    const atUnmount = samples.reduce((best, r) =>
      Math.abs(r.t - unmount) < Math.abs((best?.t ?? 1e9) - unmount) ? r : best,
    null)
    summary.postExit[key] = {
      atUnmount: atUnmount ? num(atUnmount, key) : null,
      visible050: firstAbove(key, 0.5),
      msAfterUnmountTo050: (() => {
        const v = firstAbove(key, 0.5)
        return v != null ? v - unmount : null
      })(),
    }
  }
}

console.log(JSON.stringify(summary, null, 2))

fs.writeFileSync(
  path.join(OUT, `${TAG}-samples.json`),
  JSON.stringify({ summary, samples }, null, 2),
)

await browser.close()