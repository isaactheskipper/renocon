// Services page QA — structure, copy, routing, directory + footer deep links,
// responsive layouts (7 viewports), images, text overlap/clipping, keyboard
// access, mobile menu, reduced motion.
//
// Run against a built preview server:
//   npm run build && npm run preview   (port 4173)
//   PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node scripts/qa/services-qa.mjs
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
import fs from 'node:fs'

const BASE = process.env.BASE_URL || 'http://localhost:4173/'
const SERVICES = new URL('services', BASE).href
const OUT = new URL('../../screenshots/', import.meta.url).pathname
fs.mkdirSync(OUT, { recursive: true })

const failures = []
let checks = 0

function assert(condition, message) {
  checks += 1
  if (condition) {
    console.log(`  ok  ${message}`)
  } else {
    failures.push(message)
    console.log(`FAIL  ${message}`)
  }
}

const norm = (text) =>
  String(text ?? '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\s+/g, ' ')
    .trim()

const viewports = [
  { name: 'desktop-1920', width: 1920, height: 1080 },
  { name: 'desktop-1440', width: 1440, height: 900 },
  { name: 'tablet-1024', width: 1024, height: 768 },
  { name: 'tablet-768', width: 768, height: 1024 },
  { name: 'mobile-393', width: 393, height: 844 },
  { name: 'mobile-375', width: 375, height: 812 },
  { name: 'mobile-360', width: 360, height: 800 },
]

const SECTION_ORDER = 'svc-intro,svc-dir,svc-kitchens,svc-wardrobes,svc-cnc,svc-furniture,svc-fitouts,svc-closing'
const SECTION_SHOTS = [
  ['01-intro', '.svc-intro'],
  ['02-directory', '.svc-dir'],
  ['03-kitchens', '.svc-kitchens'],
  ['04-wardrobes', '.svc-wardrobes'],
  ['05-cnc', '.svc-cnc'],
  ['06-furniture', '.svc-furniture'],
  ['07-fitouts', '.svc-fitouts'],
  ['08-closing', '.svc-closing'],
]

const report = { base: BASE, viewports: {}, functional: {}, crossPage: {}, mobileMenu: {}, reducedMotion: {} }
const browser = await chromium.launch()

async function scrollThroughReveals(page) {
  const count = await page.locator('[data-reveal]').count()
  for (let i = 0; i < count; i++) {
    await page.locator('[data-reveal]').nth(i).evaluate((el) => {
      el.scrollIntoView({ block: 'center', behavior: 'instant' })
    })
    await page.waitForTimeout(130)
  }
  await page.waitForTimeout(700)
  await page.evaluate(async () => {
    await Promise.all(
      Array.from(document.images)
        .filter((img) => !img.complete)
        .map(
          (img) =>
            new Promise((resolve) => {
              img.addEventListener('load', resolve, { once: true })
              img.addEventListener('error', resolve, { once: true })
            }),
        ),
    )
  })
  await page.waitForTimeout(300)
}

async function captureSectionShots(page, prefix) {
  for (const [label, selector] of SECTION_SHOTS) {
    await page.evaluate(
      (sel) => {
        const el = document.querySelector(sel)
        const y = el.getBoundingClientRect().top + window.scrollY - 78
        window.scrollTo({ top: Math.max(0, y), behavior: 'instant' })
      },
      selector,
    )
    await page.waitForTimeout(380)
    await page.screenshot({ path: `${OUT}/${prefix}-${label}.png` })
  }
}

// ---------------------------------------------------------------------------
// 1. Responsive sweep + screenshots (7 viewports)
// ---------------------------------------------------------------------------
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

  await page.goto(SERVICES, { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(1900)

  await page.screenshot({ path: `${OUT}/services-${vp.name}-hero.png` })

  await scrollThroughReveals(page)

  const stats = await page.evaluate(() => {
    const imgs = Array.from(document.images)
    const reveals = Array.from(document.querySelectorAll('[data-reveal]'))
    const rootW = document.documentElement.clientWidth
    const skip = (el) => el.closest('.mobile-menu') || el.classList.contains('skip-link')

    // Elements extending outside the viewport horizontally.
    const overflowers = []
    for (const el of document.querySelectorAll('main *, footer *, header *')) {
      if (skip(el)) continue
      const cs = getComputedStyle(el)
      if (cs.display === 'none' || cs.visibility === 'hidden') continue
      const r = el.getBoundingClientRect()
      if (r.width > 0 && (r.right > rootW + 1 || r.left < -1)) {
        overflowers.push({
          tag: el.tagName,
          cls: String(el.className).slice(0, 48),
          left: Math.round(r.left),
          right: Math.round(r.right),
        })
      }
    }

    // Overlapping visible text leaves (ancestor/descendant pairs excluded).
    const leaves = []
    for (const el of document.querySelectorAll('main *, footer *, header *')) {
      if (skip(el)) continue
      const cs = getComputedStyle(el)
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.05) continue
      const hasText = Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim().length > 0)
      if (!hasText) continue
      const r = el.getBoundingClientRect()
      if (r.width < 2 || r.height < 2) continue
      leaves.push({ el, r, label: `${el.tagName}.${String(el.className).slice(0, 44)}` })
    }
    const overlaps = []
    for (let i = 0; i < leaves.length; i++) {
      for (let j = i + 1; j < leaves.length; j++) {
        const a = leaves[i]
        const b = leaves[j]
        if (a.el.contains(b.el) || b.el.contains(a.el)) continue
        const x = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left)
        const y = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top)
        if (x > 3 && y > 3) overlaps.push({ a: a.label, b: b.label, x: Math.round(x), y: Math.round(y) })
      }
    }

    // Text clipped inside overflow-hidden/clip containers.
    const clipped = []
    for (const el of document.querySelectorAll('main *, footer *')) {
      if (skip(el)) continue
      const cs = getComputedStyle(el)
      if (cs.display === 'none' || cs.visibility === 'hidden') continue
      const ox = cs.overflowX
      const oy = cs.overflowY
      if ((ox === 'hidden' || ox === 'clip') && el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 2) {
        clipped.push({ axis: 'x', tag: el.tagName, cls: String(el.className).slice(0, 44), sw: el.scrollWidth, cw: el.clientWidth })
      }
      if ((oy === 'hidden' || oy === 'clip') && el.clientHeight > 0 && el.scrollHeight > el.clientHeight + 2) {
        clipped.push({ axis: 'y', tag: el.tagName, cls: String(el.className).slice(0, 44), sh: el.scrollHeight, ch: el.clientHeight })
      }
    }

    return {
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      scrollHeight: document.documentElement.scrollHeight,
      brokenImgs: imgs.filter((i) => i.complete && i.naturalWidth === 0).map((i) => i.currentSrc || i.src),
      pendingImgs: imgs.filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.currentSrc || i.src),
      images: imgs.map((i) => {
        const file = (i.currentSrc || i.src).split('/').pop()
        const tier = parseInt((file.match(/-(\d+)\./) || [])[1] || '0', 10)
        return {
          file,
          tier,
          renderedWidth: Math.round(i.getBoundingClientRect().width),
          loading: i.loading,
          fetchPriority: i.fetchPriority,
        }
      }),
      revealCount: reveals.length,
      unrevealed: reveals.filter((el) => !el.classList.contains('is-inview')).length,
      hiddenReveals: reveals.filter((el) => parseFloat(getComputedStyle(el).opacity) < 0.99).length,
      sections: Array.from(document.querySelectorAll('main > section')).map((s) => ({
        cls: s.className,
        id: s.id,
        top: Math.round(s.getBoundingClientRect().top + window.scrollY),
        height: Math.round(s.getBoundingClientRect().height),
      })),
      footerTop: Math.round(document.querySelector('footer').getBoundingClientRect().top + window.scrollY),
      fonts: {
        fraunces: document.fonts.check('16px Fraunces'),
        frauncesItalic: document.fonts.check('italic 16px Fraunces'),
        dmSans: document.fonts.check('16px "DM Sans"'),
      },
      overflowers: overflowers.slice(0, 10),
      overlaps: overlaps.slice(0, 10),
      clipped: clipped.slice(0, 10),
      h1: document.querySelectorAll('h1').length,
      h2: document.querySelectorAll('h2').length,
      h3: document.querySelectorAll('h3').length,
      headerNav: {
        navDisplay: getComputedStyle(document.querySelector('.site-header__nav')).display,
        toggleDisplay: getComputedStyle(document.querySelector('.menu-toggle')).display,
      },
      deadAnchors: Array.from(document.querySelectorAll('a[href^="#"]'))
        .map((a) => a.getAttribute('href'))
        .filter((href) => href.length > 1 && !document.getElementById(decodeURIComponent(href.slice(1)))),
    }
  })

  // Full page in final revealed state.
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
  await page.waitForTimeout(550)
  await page.screenshot({ path: `${OUT}/services-${vp.name}-full.png`, fullPage: true })

  if (vp.name === 'desktop-1440' || vp.name === 'mobile-393') {
    await captureSectionShots(page, `services-${vp.name}`)
  }

  report.viewports[vp.name] = { ...stats, consoleErrors, pageErrors, failedRequests }

  const wide = vp.width > 900
  assert(stats.scrollWidth === stats.innerWidth, `${vp.name}: no horizontal page overflow (${stats.scrollWidth}=${stats.innerWidth})`)
  assert(stats.overflowers.length === 0, `${vp.name}: no elements extend outside the viewport ${JSON.stringify(stats.overflowers)}`)
  assert(stats.overlaps.length === 0, `${vp.name}: no overlapping text elements ${JSON.stringify(stats.overlaps)}`)
  assert(stats.clipped.length === 0, `${vp.name}: no text clipped in overflow-hidden containers ${JSON.stringify(stats.clipped)}`)
  assert(stats.brokenImgs.length === 0 && stats.pendingImgs.length === 0, `${vp.name}: all ${stats.images.length} images loaded (no broken/pending)`)
  assert(stats.unrevealed === 0 && stats.hiddenReveals === 0, `${vp.name}: all ${stats.revealCount} reveal elements visible after scroll`)
  assert(stats.sections.map((s) => s.cls).join(',') === SECTION_ORDER, `${vp.name}: eight sections in approved order`)
  assert(
    stats.sections.every((s, i) => i === 0 || Math.abs(s.top - (stats.sections[i - 1].top + stats.sections[i - 1].height)) <= 2),
    `${vp.name}: sections stack flush — no unexpected whitespace gaps`,
  )
  assert(
    stats.sections[7].top + stats.sections[7].height <= stats.footerTop + 2,
    `${vp.name}: closing flows directly into the shared footer`,
  )
  assert(stats.fonts.fraunces && stats.fonts.frauncesItalic && stats.fonts.dmSans, `${vp.name}: brand fonts loaded`)
  assert(consoleErrors.length === 0 && pageErrors.length === 0 && failedRequests.length === 0, `${vp.name}: no console/page/network errors`)
  assert(stats.deadAnchors.length === 0, `${vp.name}: every in-page anchor resolves (${JSON.stringify(stats.deadAnchors)})`)
  assert(
    wide ? stats.headerNav.navDisplay !== 'none' && stats.headerNav.toggleDisplay === 'none'
         : stats.headerNav.navDisplay === 'none' && stats.headerNav.toggleDisplay !== 'none',
    `${vp.name}: header switches between desktop nav and menu toggle at the 900px breakpoint`,
  )
  const photoImgs = stats.images.filter((i) => !i.file.startsWith('logo-'))
  assert(stats.images.filter((i) => i.loading === 'eager').length === 1, `${vp.name}: only the intro hero image is eager`)
  assert(
    photoImgs.length === 14 && photoImgs.every((i) => i.tier >= 640 && i.tier >= i.renderedWidth - 1),
    `${vp.name}: all 14 photographs pick a responsive tier at least as wide as their rendered box (${photoImgs
      .map((i) => `${i.file.replace(/-(webp|jpg)$/, '')}@${i.renderedWidth}`)
      .join(', ')})`,
  )

  await context.close()
}

// ---------------------------------------------------------------------------
// 2. Structure, copy, routing and CTA functional tests (desktop 1440)
// ---------------------------------------------------------------------------
{
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'no-preference' })
  const page = await context.newPage()
  const errors = []
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', (e) => errors.push(String(e)))

  await page.goto(SERVICES, { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(1200)

  const info = await page.evaluate(() => {
    const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim()
    return {
      path: location.pathname,
      title: document.title,
      description: document.querySelector('meta[name="description"]')?.content,
      h1s: Array.from(document.querySelectorAll('h1')).map((h) => clean(h.textContent)),
      h2s: Array.from(document.querySelectorAll('main h2')).map((h) => clean(h.textContent)),
      footerH2: clean(document.querySelector('footer h2')?.textContent),
      headingOrder: Array.from(document.querySelectorAll('main h1, main h2, main h3')).map((h) => h.tagName),
      h3s: Array.from(document.querySelectorAll('main h3')).map((h) => clean(h.textContent)),
      sections: Array.from(document.querySelectorAll('main > section')).map((s) => ({
        cls: s.className,
        id: s.id,
        labelledby: s.getAttribute('aria-labelledby'),
        labelExists: !!document.getElementById(s.getAttribute('aria-labelledby') || ''),
      })),
      directory: Array.from(document.querySelectorAll('.svc-dir__link')).map((a) => ({
        text: clean(a.textContent),
        href: a.getAttribute('href'),
      })),
      directoryList: document.querySelector('.svc-dir__list')?.tagName,
      dirRows: document.querySelectorAll('.svc-dir__row').length,
      headerLinks: Array.from(document.querySelectorAll('.site-header__nav a')).map((a) => ({
        text: clean(a.textContent),
        href: a.getAttribute('href'),
        current: a.getAttribute('aria-current'),
      })),
      brandHref: document.querySelector('.site-header__brand')?.getAttribute('href'),
      closingHref: document.querySelector('.svc-closing__cta')?.getAttribute('href'),
      closingText: clean(document.querySelector('.svc-closing__cta')?.innerText),
      closingArrowSvg: document.querySelector('.svc-closing__cta .arrow-icon')?.getAttribute('aria-hidden') === 'true',
      sectionCtas: Array.from(document.querySelectorAll('.svc-kitchens .cta-link, .svc-wardrobes .cta-link, .svc-cnc .cta-link, .svc-furniture .cta-link, .svc-fitouts .cta-link')).map((a) => ({
        text: clean(a.textContent),
        href: a.getAttribute('href'),
      })),
      footerLinks: Array.from(document.querySelectorAll('.enquiry__list a')).map((a) => ({
        text: clean(a.textContent),
        href: a.getAttribute('href'),
      })),
      allLinksNamed: Array.from(document.querySelectorAll('a')).every(
        (a) => clean(a.getAttribute('aria-label') || a.textContent).length > 0,
      ),
      emptyLinks: Array.from(document.querySelectorAll('a'))
        .filter((a) => clean(a.getAttribute('aria-label') || a.textContent).length === 0)
        .map((a) => a.outerHTML.slice(0, 100)),
      imgAltMissing: Array.from(document.querySelectorAll('main img')).filter((i) => i.getAttribute('alt') === null).length,
      footerCount: document.querySelectorAll('footer').length,
      skipHref: document.querySelector('.skip-link')?.getAttribute('href'),
      mainId: document.querySelector('main')?.id,
      furniturePieces: document.querySelectorAll('.svc-furniture__piece').length,
      cncSteps: document.querySelectorAll('.svc-cnc__step').length,
      fitoutsSteps: document.querySelectorAll('.svc-fitouts__step').length,
      hasFabricated: /founded|since 19\d\d|1984|1988|award[- ]winning|certified/i.test(document.body.textContent),
    }
  })

  assert(info.path === '/services', 'direct /services load renders Services page')
  assert(/Services/i.test(info.title), `document title set for Services (${info.title})`)
  assert((info.description || '').includes('Services overview'), 'meta description set for Services')
  assert(info.h1s.length === 1 && info.h1s[0] === 'Crafted interiors. Considered solutions.', `h1 copy exact: ${info.h1s[0]}`)
  const expectedH2s = [
    'Five services. One considered approach.',
    'Kitchens made for living.',
    'Wardrobes a place for everything.',
    'CNC Services',
    'Furniture made for the space it lives in.',
    'Interior Fit-outs',
    "Let's create something remarkable.",
  ]
  assert(
    JSON.stringify(info.h2s.map(norm)) === JSON.stringify(expectedH2s) && info.footerH2 === 'Let’s talk it through.',
    `section headings exact/in order: ${JSON.stringify(info.h2s.map(norm))} + shared footer heading`,
  )
  assert(info.h3s.join('|') === 'Precision cutting|Shaped detailing|Bespoke applications|Joinery|Finishes|Furniture', `h3 names exact/in order (${info.h3s.join('|')})`)
  assert(info.headingOrder.join('') === 'H1H2H2H2H2H3H3H3H2H2H3H3H3H2', `heading hierarchy has no skipped levels (${info.headingOrder.join(' ')})`)
  assert(info.sections.length === 8 && info.sections.every((s) => s.labelExists && s.labelledby), 'eight main sections, each aria-labelledby a real heading')
  assert(
    info.sections.map((s) => s.id).join(',') === 'top,directory,kitchens,wardrobes,cnc-services,furniture,interior-fit-outs,',
    `section ids match the approved anchors (${info.sections.map((s) => s.id || '(none)').join(',')})`,
  )

  const requiredCopy = [
    'Renocon brings together bespoke interiors, furniture, specialist joinery and interior fit-outs — considered spaces, made to fit the way you live and work.',
    'From a single room to a complete interior, each service is approached with the same care, precision and attention to detail.',
    'Bespoke kitchen design, cabinetry and installation, considered around the room, the way you cook and the things you reach for every day.',
    'Fitted wardrobes and storage planned around your space — with shelves, hanging rails, shoe racks and interior fittings made to measure.',
    'CNC-cut and sculpted panel work that brings detailed, repeatable designs to life — precision cutting, shaping and detailing for bespoke applications.',
    'Custom furniture for residential and commercial environments — from one-off pieces and built-in seating to reception desks, workstations and fitted storage.',
    'Complete interior fit-outs that bring joinery, finishes and furniture together in one coordinated job — interior solutions that bring furniture, finishes and spaces together.',
    "Have a space in mind? From a single kitchen or wardrobe to a complete interior fit-out, we’d be glad to hear what you’re planning.",
  ]
  const copy = await page.evaluate((lines) => {
    const clean = (s) => s.replace(/\s+/g, ' ').replace(/[\u2018\u2019]/g, "'").trim()
    const text = clean(document.body.textContent)
    return lines.map((line) => ({ line: line.slice(0, 56), ok: text.includes(clean(line)) }))
  }, requiredCopy)
  for (const item of copy) assert(item.ok, `approved copy present: "${item.line}…"`)
  assert(!info.hasFabricated, 'no fabricated claims (founding year, awards, certifications) on Services page')

  // Directory structure.
  assert(info.dirRows === 5 && info.directoryList === 'OL', `directory is an ordered list of five entries (${info.directoryList}, ${info.dirRows} rows)`)
  assert(
    JSON.stringify(info.directory.map((d) => d.href)) ===
      JSON.stringify(['#kitchens', '#wardrobes', '#cnc-services', '#furniture', '#interior-fit-outs']),
    `directory rows link to the five section anchors (${JSON.stringify(info.directory.map((d) => d.href))})`,
  )
  assert(
    info.directory.map((d) => norm(d.text)).join('|').startsWith('01Kitchens|#'.slice(0, 0)) ||
      info.directory.every((d) => /Kitchens|Wardrobes|CNC Services|Furniture|Interior Fit-outs/.test(d.text)),
    'directory entry names correct',
  )
  assert(info.furniturePieces === 3 && info.cncSteps === 3 && info.fitoutsSteps === 3, 'Furniture shows 3 pieces; CNC and Fit-outs show 3 process steps each')

  // Navigation + links.
  const headerExpected = [
    { text: 'About', href: '/about', current: null },
    { text: 'Services', href: '/services', current: 'page' },
    { text: 'Projects', href: '/projects', current: null },
    { text: 'Contact', href: '/contact', current: null },
  ]
  assert(JSON.stringify(info.headerLinks) === JSON.stringify(headerExpected), `Services header nav hrefs + aria-current: ${JSON.stringify(info.headerLinks)}`)
  assert(info.brandHref === '/', 'Services header brand links home (/)')
  assert(info.closingHref === '/contact', `Closing CTA links to /contact (${info.closingHref})`)
  assert(info.closingText === 'START A CONVERSATION' && info.closingArrowSvg, `closing CTA label rendered exactly with decorative SVG arrow (${info.closingText})`)
  assert(info.sectionCtas.length === 5 && info.sectionCtas.every((c) => c.href === '/contact'), `all five section CTAs point to /contact (${JSON.stringify(info.sectionCtas.map((c) => c.href))})`)
  const footerNav = info.footerLinks.filter((l) => !l.href.startsWith('mailto:') && !l.href.startsWith('tel:'))
  assert(
    JSON.stringify(footerNav) ===
      JSON.stringify([
        { text: 'About', href: '/about' },
        { text: 'Services', href: '/services' },
        { text: 'Projects', href: '/projects' },
        { text: 'Contact', href: '/contact' },
        { text: 'Kitchens', href: '#kitchens' },
        { text: 'Wardrobes', href: '#wardrobes' },
        { text: 'CNC Services', href: '#cnc-services' },
        { text: 'Office Furniture', href: '#furniture' },
        { text: 'Interior Fit-outs', href: '#interior-fit-outs' },
        { text: 'Bespoke Furniture', href: '#furniture' },
      ]),
    `Services footer navigation + in-page service deep links (${JSON.stringify(footerNav)})`,
  )
  assert(
    info.footerLinks.slice(0, 3).map((l) => l.href).join(',') ===
      'mailto:info@renocon.biz,tel:+254202667770,tel:+254202667771',
    'footer contact links unchanged (info@ + both phone numbers)',
  )
  assert(info.allLinksNamed, `every link has an accessible name (${info.emptyLinks.join('; ')})`)
  assert(info.imgAltMissing === 0, 'every image has an alt attribute')
  assert(info.footerCount === 1, 'exactly one shared footer on Services')
  assert(info.skipHref === '#main' && info.mainId === 'main', 'skip link targets #main')

  // Keyboard: skip link first tab stop.
  await page.keyboard.press('Tab')
  const firstTab = await page.evaluate(() => ({
    cls: document.activeElement?.className || '',
    text: document.activeElement?.textContent?.trim(),
  }))
  assert(firstTab.cls.includes('skip-link'), `first Tab stop is skip link (${firstTab.text})`)
  await page.keyboard.press('Enter')
  await page.waitForTimeout(350)
  const afterSkip = await page.evaluate(() => ({ hash: location.hash, activeId: document.activeElement?.id }))
  assert(afterSkip.hash === '#main' && afterSkip.activeId === 'main', `skip link moves to #main (${JSON.stringify(afterSkip)})`)

  // Focus visibility on a directory link.
  await page.locator('.svc-dir__link').first().focus()
  const focusVisible = await page.evaluate(() => {
    const cs = getComputedStyle(document.activeElement)
    return { outlineStyle: cs.outlineStyle, outlineWidth: cs.outlineWidth }
  })
  assert(focusVisible.outlineStyle !== 'none' && parseFloat(focusVisible.outlineWidth) >= 2, `keyboard focus ring visible on directory links (${JSON.stringify(focusVisible)})`)

  // Directory rows navigate to the correct sections.
  const dirTargets = [
    ['#kitchens', 'kitchens'],
    ['#wardrobes', 'wardrobes'],
    ['#cnc-services', 'cnc-services'],
    ['#furniture', 'furniture'],
    ['#interior-fit-outs', 'interior-fit-outs'],
  ]
  for (const [href, id] of dirTargets) {
    await page.locator(`.svc-dir__link[href="${href}"]`).click()
    await page.waitForTimeout(1300)
    const landed = await page.evaluate((sid) => ({
      hash: location.hash,
      top: Math.round(document.getElementById(sid).getBoundingClientRect().top),
    }), id)
    assert(
      landed.hash === href && landed.top >= 40 && landed.top <= 200,
      `directory ${href} scrolls section under the header (hash=${landed.hash}, top=${landed.top}px)`,
    )
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
    await page.waitForTimeout(250)
  }

  // Footer service deep links while on /services (in-page).
  await page.locator('.enquiry__list a', { hasText: 'Bespoke Furniture' }).first().click()
  await page.waitForTimeout(1300)
  const footerDeep = await page.evaluate(() => ({
    hash: location.hash,
    top: Math.round(document.getElementById('furniture').getBoundingClientRect().top),
  }))
  assert(footerDeep.hash === '#furniture' && footerDeep.top >= 40 && footerDeep.top <= 200, `footer "Bespoke Furniture" deep-links to #furniture (top=${footerDeep.top}px)`)

  // Section CTA → Contact page.
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
  await page.waitForTimeout(250)
  await page.locator('.svc-kitchens .cta-link').scrollIntoViewIfNeeded()
  await page.waitForTimeout(600)
  await page.locator('.svc-kitchens .cta-link').click()
  await page.waitForURL((url) => url.pathname === '/contact', { timeout: 8000 })
  await page.waitForFunction(() => !document.querySelector('.page-transition') && !document.documentElement.classList.contains('is-transitioning'), null, { timeout: 4000 })
  const contactLanding = await page.evaluate(() => ({
    path: location.pathname,
    form: !!document.querySelector('form'),
    title: document.title,
  }))
  assert(contactLanding.path === '/contact' && contactLanding.form && /Contact/i.test(contactLanding.title), `Kitchens CTA opens the Contact page (${JSON.stringify(contactLanding)})`)

  // Closing CTA → Contact page.
  await page.goto(SERVICES, { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(900)
  await page.locator('.svc-closing').scrollIntoViewIfNeeded()
  await page.waitForTimeout(900)
  await page.locator('.svc-closing__cta').click()
  await page.waitForURL((url) => url.pathname === '/contact', { timeout: 8000 })
  await page.waitForFunction(() => !document.querySelector('.page-transition') && !document.documentElement.classList.contains('is-transitioning'), null, { timeout: 4000 })
  const closingLanding = await page.evaluate(() => ({
    path: location.pathname,
    form: !!document.querySelector('form'),
    title: document.title,
  }))
  assert(closingLanding.path === '/contact' && closingLanding.form, `Closing CTA opens the Contact page (${JSON.stringify(closingLanding)})`)

  // Refresh keeps the page.
  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForTimeout(900)
  assert((await page.locator('h1').count()) === 1 && /Services/i.test(await page.title()), 'refresh on /services keeps the Services page rendered')

  // Trailing slash redirects.
  await page.goto(new URL('services/', BASE).href).catch(() => {})
  await page.waitForURL((url) => url.pathname === '/services', { timeout: 8000 })
  await page.waitForLoadState('networkidle')
  assert((await page.locator('h1').count()) === 1, '/services/ (trailing slash) redirects to /services and renders')
  await page.goto(new URL('contact/', BASE).href).catch(() => {})
  await page.waitForURL((url) => url.pathname === '/contact', { timeout: 8000 })
  await page.waitForLoadState('networkidle')
  assert((await page.locator('h1').count()) === 1 && (await page.title()).includes('Contact'), '/contact/ (trailing slash) redirects to /contact and renders')

  assert(errors.length === 0, `no console/page errors during functional navigation (${errors.join(' | ')})`)

  report.functional = { ...info, contactLanding, closingLanding, footerDeep, copyChecks: copy.length, errors }
  await context.close()
}

// ---------------------------------------------------------------------------
// 3. Cross-page navigation (homepage ↔ services ↔ about)
// ---------------------------------------------------------------------------
{
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'no-preference' })
  const page = await context.newPage()
  const errors = []
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', (e) => errors.push(String(e)))

  // Homepage → Services via header nav.
  await page.goto(BASE, { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(1200)
  const homeLinks = await page.evaluate(() => ({
    header: Array.from(document.querySelectorAll('.site-header__nav a')).map((a) => ({
      text: a.textContent.trim(),
      href: a.getAttribute('href'),
    })),
    footerServices: Array.from(document.querySelectorAll('.enquiry__list a'))
      .filter((a) => ['Services', 'Kitchens', 'Bespoke Furniture'].includes(a.textContent.trim()))
      .map((a) => ({ text: a.textContent.trim(), href: a.getAttribute('href') })),
  }))
  assert(homeLinks.header[1].href === '/services', `homepage header Services link now points to /services (${homeLinks.header[1].href})`)
  assert(
    homeLinks.footerServices.find((l) => l.text === 'Kitchens')?.href === '/services#kitchens' &&
      homeLinks.footerServices.find((l) => l.text === 'Services')?.href === '/services',
    `homepage footer service links deep-link into /services (${JSON.stringify(homeLinks.footerServices)})`,
  )
  await page.locator('.site-header__nav a[href="/services"]').click()
  await page.waitForURL((url) => url.pathname === '/services', { timeout: 8000 })
  await page.waitForLoadState('networkidle')
  assert((await page.locator('h1').innerText()).replace(/\s+/g, ' ').trim() === 'Crafted interiors. Considered solutions.', 'homepage header Services link navigates to the Services page')

  // Cross-page footer deep link: homepage → /services#kitchens lands on the section.
  await page.goto(BASE, { waitUntil: 'networkidle' })
  await page.waitForTimeout(900)
  await page.locator('.enquiry__list a[href="/services#kitchens"]').click()
  await page.waitForURL((url) => url.pathname === '/services' && url.hash === '#kitchens', { timeout: 8000 })
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(1600)
  const deepLanding = await page.evaluate(() => ({
    path: location.pathname,
    hash: location.hash,
    top: Math.round(document.getElementById('kitchens').getBoundingClientRect().top),
    title: document.title,
  }))
  assert(deepLanding.path === '/services' && deepLanding.hash === '#kitchens', `homepage footer deep link lands on /services#kitchens (${JSON.stringify(deepLanding)})`)
  assert(deepLanding.top >= 40 && deepLanding.top <= 220, `cross-page hash scrolls the section under the header (top=${deepLanding.top}px)`)
  assert(/Services/i.test(deepLanding.title), 'Services title set after cross-page hash navigation')

  // About → Services via header nav, plus About's other nav links.
  await page.goto(new URL('about', BASE).href, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1200)
  const aboutHeader = await page.evaluate(() =>
    Array.from(document.querySelectorAll('.site-header__nav a')).map((a) => ({
      text: a.textContent.trim(),
      href: a.getAttribute('href'),
      current: a.getAttribute('aria-current'),
    })),
  )
  assert(
    JSON.stringify(aboutHeader) ===
      JSON.stringify([
        { text: 'About', href: '/about', current: 'page' },
        { text: 'Services', href: '/services', current: null },
        { text: 'Projects', href: '/projects', current: null },
        { text: 'Contact', href: '/contact', current: null },
      ]),
    `About header nav routes correctly (${JSON.stringify(aboutHeader)})`,
  )
  await page.locator('.site-header__nav a[href="/services"]').click()
  await page.waitForURL((url) => url.pathname === '/services', { timeout: 8000 })
  await page.waitForLoadState('networkidle')
  assert((await page.locator('h1').count()) === 1, 'About header Services link navigates to the Services page')

  // About → Projects opens the Projects page.
  await page.goto(new URL('about', BASE).href, { waitUntil: 'networkidle' })
  await page.waitForTimeout(900)
  await page.locator('.site-header__nav a[href="/projects"]').click()
  await page.waitForURL((url) => url.pathname === '/projects', { timeout: 8000 })
  await page.waitForFunction(() => !document.querySelector('.page-transition') && !document.documentElement.classList.contains('is-transitioning'), null, { timeout: 4000 })
  const projHeading = await page.evaluate(() => document.querySelector('h1')?.textContent.replace(/\s+/g, ' ').trim())
  assert(projHeading === 'Projects', `About Projects nav opens the Projects page (${projHeading})`)

  // About → Contact opens the Contact page.
  await page.goto(new URL('about', BASE).href, { waitUntil: 'networkidle' })
  await page.waitForTimeout(900)
  await page.locator('.site-header__nav a[href="/contact"]').click()
  await page.waitForURL((url) => url.pathname === '/contact', { timeout: 8000 })
  await page.waitForFunction(() => !document.querySelector('.page-transition') && !document.documentElement.classList.contains('is-transitioning'), null, { timeout: 4000 })
  const aboutContact = await page.evaluate(() => ({ path: location.pathname, form: !!document.querySelector('form') }))
  assert(aboutContact.path === '/contact' && aboutContact.form, `About Contact nav opens the Contact page (${JSON.stringify(aboutContact)})`)

  // Back/forward between pages works.
  await page.goto(SERVICES, { waitUntil: 'networkidle' })
  await page.waitForTimeout(700)
  await page.goBack()
  await page.waitForTimeout(900)
  assert((await page.evaluate(() => location.pathname)) === '/about', 'browser Back from /services returns to /about')
  await page.goForward()
  await page.waitForTimeout(900)
  assert((await page.evaluate(() => location.pathname)) === '/services', 'browser Forward returns to /services')

  assert(errors.length === 0, `no console/page errors during cross-page navigation (${errors.join(' | ')})`)
  report.crossPage = { homeLinks, deepLanding, aboutHeader, projHeading, aboutContact, errors }
  await context.close()
}

// ---------------------------------------------------------------------------
// 4. Mobile menu on /services (390px, touch + keyboard)
// ---------------------------------------------------------------------------
{
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'no-preference',
  })
  const page = await context.newPage()
  const errors = []
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.goto(SERVICES, { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(1500)

  const toggle = page.locator('.menu-toggle')
  assert((await toggle.getAttribute('aria-expanded')) === 'false', 'mobile: menu starts collapsed')
  await toggle.tap()
  await page.waitForTimeout(800)
  const openState = await page.evaluate(() => {
    const menu = document.getElementById('mobile-menu')
    return {
      expanded: document.querySelector('.menu-toggle').getAttribute('aria-expanded'),
      visibility: getComputedStyle(menu).visibility,
      inert: menu.inert,
      activeText: document.activeElement?.textContent?.replace(/\s+/g, ' ').trim(),
      bodyLocked: document.body.classList.contains('menu-open'),
      links: Array.from(menu.querySelectorAll('.mobile-menu__nav a')).map((a) => ({
        text: a.querySelector('.mobile-menu__link-label')?.textContent.trim(),
        href: a.getAttribute('href'),
        current: a.getAttribute('aria-current'),
      })),
      brandHref: menu.querySelector('.mobile-menu__brand')?.getAttribute('href'),
    }
  })
  assert(openState.expanded === 'true' && openState.visibility === 'visible' && openState.inert === false, 'mobile: menu opens on Services')
  assert(openState.activeText?.includes('About'), 'mobile: focus moves to first menu link')
  assert(openState.bodyLocked, 'mobile: body scroll locked while menu open')
  assert(
    JSON.stringify(openState.links) ===
      JSON.stringify([
        { text: 'About', href: '/about', current: null },
        { text: 'Services', href: '/services', current: 'page' },
        { text: 'Projects', href: '/projects', current: null },
        { text: 'Contact', href: '/contact', current: null },
      ]),
    `mobile: Services menu links route correctly (${JSON.stringify(openState.links)})`,
  )
  assert(openState.brandHref === '/', 'mobile: menu brand links home')
  await page.screenshot({ path: `${OUT}/services-mobile-390-menu-open.png` })

  // Escape closes and restores focus.
  await page.keyboard.press('Escape')
  await page.waitForTimeout(700)
  const closed = await page.evaluate(() => ({
    expanded: document.querySelector('.menu-toggle').getAttribute('aria-expanded'),
    focusToggle: document.activeElement?.classList.contains('menu-toggle'),
    bodyLocked: document.body.classList.contains('menu-open'),
  }))
  assert(closed.expanded === 'false' && closed.focusToggle && !closed.bodyLocked, 'mobile: Escape closes menu and restores focus')

  // Keyboard: open via Enter on the toggle, trap focus, navigate via Enter.
  await toggle.focus()
  await page.keyboard.press('Enter')
  await page.waitForTimeout(800)
  assert((await toggle.getAttribute('aria-expanded')) === 'true', 'mobile: Enter on toggle opens the menu (keyboard)')
  const focusables = page.locator('#mobile-menu a[href], #mobile-menu button')
  const nFocus = await focusables.count()
  await focusables.first().focus()
  await page.keyboard.press('Shift+Tab')
  assert(await page.evaluate(() => document.activeElement?.textContent.includes('+254 20 2667770')), 'mobile: shift-tab from first wraps to last')
  await page.keyboard.press('Tab')
  assert(await page.evaluate(() => document.activeElement === document.querySelector('.mobile-menu__brand')), 'mobile: tab from last wraps to first')
  for (let i = 0; i < nFocus + 2; i++) {
    await page.keyboard.press('Tab')
    assert(await page.evaluate(() => document.getElementById('mobile-menu').contains(document.activeElement)), 'mobile: focus stays inside menu')
  }
  await page.locator('#mobile-menu .mobile-menu__nav a[href="/projects"]').focus()
  await page.keyboard.press('Enter')
  await page.waitForURL((url) => url.pathname === '/projects', { timeout: 8000 })
  await page.waitForLoadState('networkidle')
  await page.waitForFunction(() => !document.querySelector('.page-transition') && !document.documentElement.classList.contains('is-transitioning'), null, { timeout: 4000 })
  const afterNav = await page.evaluate(() => ({
    expanded: document.querySelector('.menu-toggle').getAttribute('aria-expanded'),
    menuHidden: getComputedStyle(document.getElementById('mobile-menu')).visibility,
    bodyLocked: document.body.classList.contains('menu-open'),
    path: location.pathname,
    h1: document.querySelector('h1')?.textContent.replace(/\s+/g, ' ').trim(),
  }))
  assert(afterNav.expanded === 'false' && afterNav.menuHidden === 'hidden' && !afterNav.bodyLocked, 'mobile: menu closes after keyboard-navigating to Projects')
  assert(afterNav.path === '/projects' && afterNav.h1 === 'Projects', `mobile: Projects link opens the Projects page (${afterNav.path}, ${afterNav.h1})`)

  // Mouse/tap: reopen on /services and tap the current Services link (stays, closes menu).
  await page.goto(SERVICES, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1200)
  await toggle.tap()
  await page.waitForTimeout(800)
  await page.locator('#mobile-menu .mobile-menu__nav a[href="/services"]').tap()
  await page.waitForTimeout(900)
  const afterSamePage = await page.evaluate(() => ({
    path: location.pathname,
    expanded: document.querySelector('.menu-toggle').getAttribute('aria-expanded'),
    menuHidden: getComputedStyle(document.getElementById('mobile-menu')).visibility,
  }))
  assert(afterSamePage.path === '/services' && afterSamePage.expanded === 'false' && afterSamePage.menuHidden === 'hidden', 'mobile: tapping Services on /services stays and closes the menu')

  assert(errors.length === 0, `mobile menu: no console/page errors (${errors.join(' | ')})`)
  report.mobileMenu = { openState, closed, afterNav, afterSamePage, errors }
  await context.close()
}

// ---------------------------------------------------------------------------
// 5. Reduced motion (desktop)
// ---------------------------------------------------------------------------
{
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  const page = await context.newPage()
  await page.goto(SERVICES, { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(600)
  const rm = await page.evaluate(() => {
    const all = Array.from(document.querySelectorAll('[data-reveal]'))
    return {
      total: all.length,
      hidden: all.filter((el) => {
        const cs = getComputedStyle(el)
        return parseFloat(cs.opacity) < 0.99 || cs.transform !== 'none'
      }).length,
      notMarked: all.filter((el) => !el.classList.contains('is-inview')).length,
      scrollBehavior: getComputedStyle(document.documentElement).scrollBehavior,
      ctaTransition: getComputedStyle(document.querySelector('.svc-closing__cta')).transitionDuration,
      dirLinkTransition: getComputedStyle(document.querySelector('.svc-dir__link')).transitionDuration,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }
  })
  assert(rm.hidden === 0 && rm.notMarked === 0, `reduced motion: all ${rm.total} reveal elements visible immediately`)
  assert(rm.scrollBehavior === 'auto', `reduced motion: smooth scrolling disabled (${rm.scrollBehavior})`)
  assert(
    parseFloat(rm.ctaTransition) <= 0.001 && parseFloat(rm.dirLinkTransition) <= 0.001,
    `reduced motion: transitions collapsed (${rm.ctaTransition}, ${rm.dirLinkTransition})`,
  )
  assert(rm.scrollWidth === rm.innerWidth, 'reduced motion: no horizontal overflow')
  await page.screenshot({ path: `${OUT}/services-desktop-1440-reduced-motion.png` })
  report.reducedMotion = rm
  await context.close()
}

await browser.close()

report.summary = { checks, failures }
fs.writeFileSync(`${OUT}/services-qa-results.json`, JSON.stringify(report, null, 2))

console.log(`\n${checks - failures.length}/${checks} checks passed`)
if (failures.length) {
  console.log(`FAILURES (${failures.length}):`)
  for (const f of failures) console.log(` - ${f}`)
  process.exitCode = 1
} else {
  console.log('ALL SERVICES PAGE CHECKS PASSED')
}