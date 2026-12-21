// About page QA — structure, copy, routing, CTAs, responsive layouts, images,
// keyboard access, mobile menu, hover states and reduced motion.
//
// Run against a built preview server:
//   npm run build && npm run preview   (port 4173)
//   PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node scripts/qa/about-qa.mjs
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
import fs from 'node:fs'

const BASE = process.env.BASE_URL || 'http://localhost:4173/'
const ABOUT = new URL('about', BASE).href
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
  { name: 'desktop-1440', width: 1440, height: 900 },
  { name: 'tablet-1024', width: 1024, height: 768 },
  { name: 'tablet-768', width: 768, height: 1024 },
  { name: 'mobile-393', width: 393, height: 844 },
  { name: 'mobile-360', width: 360, height: 800 },
]

const report = { base: BASE, viewports: {}, functional: {}, hover: {}, mobileMenu: {}, reducedMotion: {} }
const browser = await chromium.launch()

async function scrollThroughReveals(page) {
  const count = await page.locator('[data-reveal]').count()
  for (let i = 0; i < count; i++) {
    await page.locator('[data-reveal]').nth(i).evaluate((el) => {
      el.scrollIntoView({ block: 'center', behavior: 'instant' })
    })
    await page.waitForTimeout(140)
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
  const sections = [
    ['01-about-renocon', '.about-intro'],
    ['02-our-story', '.story'],
    ['03-what-defines', '.defines'],
    ['04-capabilities', '.caps'],
    ['05-closing', '.closing'],
  ]
  for (const [label, selector] of sections) {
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
// 1. Responsive sweep + final screenshots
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

  await page.goto(ABOUT, { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(1900)

  // Hero capture before scrolling.
  await page.screenshot({ path: `${OUT}/about-${vp.name}-hero.png` })

  await scrollThroughReveals(page)

  const stats = await page.evaluate(() => {
    const imgs = Array.from(document.images)
    const reveals = Array.from(document.querySelectorAll('[data-reveal]'))
    const rootW = document.documentElement.clientWidth
    const overflowers = []
    for (const el of document.querySelectorAll('main *, footer *, header *')) {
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
      h1: document.querySelectorAll('h1').length,
      h2: document.querySelectorAll('h2').length,
      h3: document.querySelectorAll('h3').length,
    }
  })

  // Full page in final revealed state.
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
  await page.waitForTimeout(550)
  await page.screenshot({ path: `${OUT}/about-${vp.name}-full.png`, fullPage: true })

  if (vp.name === 'desktop-1440' || vp.name === 'mobile-393') {
    await captureSectionShots(page, `about-${vp.name}`)
  }

  report.viewports[vp.name] = { ...stats, consoleErrors, pageErrors, failedRequests }

  assert(stats.scrollWidth === stats.innerWidth, `${vp.name}: no horizontal page overflow (${stats.scrollWidth}=${stats.innerWidth})`)
  assert(stats.overflowers.length === 0, `${vp.name}: no elements extend outside the viewport ${JSON.stringify(stats.overflowers)}`)
  assert(stats.brokenImgs.length === 0 && stats.pendingImgs.length === 0, `${vp.name}: all ${stats.images.length} images loaded (no broken/pending)`)
  assert(stats.unrevealed === 0 && stats.hiddenReveals === 0, `${vp.name}: all ${stats.revealCount} reveal elements visible after scroll`)
  assert(
    stats.sections.map((s) => s.cls).join(',') === 'about-intro,story,defines,caps,closing',
    `${vp.name}: five sections in order`,
  )
  assert(stats.sections[4].top + stats.sections[4].height <= stats.footerTop + 1, `${vp.name}: closing flows into shared footer`)
  assert(stats.fonts.fraunces && stats.fonts.frauncesItalic && stats.fonts.dmSans, `${vp.name}: brand fonts loaded`)
  assert(consoleErrors.length === 0 && pageErrors.length === 0 && failedRequests.length === 0, `${vp.name}: no console/page/network errors`)
  const photoImgs = stats.images.filter((i) => !i.file.startsWith('logo-'))
  assert(stats.images.filter((i) => i.loading === 'eager').length === 1, `${vp.name}: only hero image is eager`)
  assert(
    photoImgs.length === 10 && photoImgs.every((i) => i.tier >= 640 && i.tier >= i.renderedWidth - 1),
    `${vp.name}: every photograph picks a responsive tier at least as wide as its rendered box (${photoImgs
      .map((i) => `${i.file.replace(/-(webp|jpg)$/, '')}@${i.renderedWidth}`)
      .join(', ')})`,
  )

  await context.close()
}

// ---------------------------------------------------------------------------
// 2. Structure, copy, routing and CTA functional tests (desktop)
// ---------------------------------------------------------------------------
{
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'no-preference' })
  const page = await context.newPage()
  const errors = []
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', (e) => errors.push(String(e)))

  await page.goto(ABOUT, { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(1200)

  const info = await page.evaluate(() => {
    const text = document.body.textContent
    const clean = (s) => s.replace(/\s+/g, ' ').trim()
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
      exploreHref: document.querySelector('.about-intro .cta-link')?.getAttribute('href'),
      exploreText: clean(document.querySelector('.about-intro .cta-link')?.innerText),
      exploreArrowSvg: document.querySelector('.about-intro .cta-link .arrow-icon')?.getAttribute('aria-hidden') === 'true',
      closingHref: document.querySelector('.closing__cta')?.getAttribute('href'),
      closingText: clean(document.querySelector('.closing__cta')?.innerText),
      closingArrowSvg: document.querySelector('.closing__cta .arrow-icon')?.getAttribute('aria-hidden') === 'true',
      headerLinks: Array.from(document.querySelectorAll('.site-header__nav a')).map((a) => ({
        text: clean(a.textContent),
        href: a.getAttribute('href'),
        current: a.getAttribute('aria-current'),
      })),
      brandHref: document.querySelector('.site-header__brand')?.getAttribute('href'),
      hasYear: /1984|1988/.test(document.body.textContent),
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
      decorativeImgs: Array.from(document.querySelectorAll('main img')).filter((i) => i.getAttribute('alt') === '').length,
      footerCount: document.querySelectorAll('footer').length,
      footerLabel: document.querySelector('footer')?.getAttribute('aria-labelledby'),
      skipHref: document.querySelector('.skip-link')?.getAttribute('href'),
      mainId: document.querySelector('main')?.id,
    }
  })

  assert(info.path === '/about', 'direct /about load renders About page')
  assert(/About/i.test(info.title), `document title set for About (${info.title})`)
  assert((info.description || '').includes('About the Renocon redesign concept'), 'meta description set for About')
  assert(info.h1s.length === 1 && info.h1s[0] === 'Spaces shaped by experience. Crafted with purpose.', `h1 copy exact: ${info.h1s[0]}`)
  const actualH2s = info.h2s.map(norm)
  const expectedH2s = [
    'Experience built into every detail.',
    'Thoughtful design. Precise execution. Lasting quality.',
    'A range of expertise. One considered approach.',
    "Let's create spaces that make a lasting impression.",
  ]
  assert(
    JSON.stringify(actualH2s) === JSON.stringify(expectedH2s) && info.footerH2 === 'Let’s talk it through.',
    `section headings exact/in order: ${JSON.stringify(actualH2s)} + shared footer heading`,
  )
  assert(info.h3s.join('|') === 'Craftsmanship|Precision|Functionality|Kitchens|Wardrobes|CNC Services|Furniture|Interior Fit-outs', 'h3 names exact/in order')
  assert(info.sections.length === 5 && info.sections.every((s) => s.labelExists && s.labelledby), 'five main sections, each aria-labelledby a real heading')
  assert(info.headingOrder.join('') === 'H1H2H2H3H3H3H2H3H3H3H3H3H2', `heading hierarchy has no skipped levels (${info.headingOrder.join(' ')})`)

  const requiredCopy = [
    // 01 — About Renocon
    'At Renocon, we bring together bespoke furniture, specialist joinery and interior fit-outs to create spaces that balance thoughtful design with practical functionality.',
    'From carefully considered details to complete interior environments, our work reflects a commitment to craftsmanship, precision and quality in every stage of execution.',
    // 02 — Our Story
    'Renocon has built its presence around the creation of thoughtfully designed interiors, bespoke furniture and quality joinery.',
    'Over the years, the company has brought together design, manufacturing and interior execution to deliver spaces that balance visual appeal with everyday functionality.',
    'From the selection of materials to the precision of the final finish, our approach is guided by experience, careful workmanship and attention to detail.',
    'We believe great spaces are not simply designed. They are carefully considered, skilfully made and built to serve the people who use them.',
    // 03 — What Defines Our Work
    'Every project brings together a series of decisions, details and processes. We focus on getting each one right, from the initial design considerations to the final finish.',
    'Careful workmanship and attention to detail shape the quality of every finished piece.',
    'Thoughtful planning, accurate execution and careful finishing bring each design together.',
    'We consider how people use their spaces, creating interiors and furniture that serve practical needs.',
    // 04 — Our Capabilities
    'From individual bespoke pieces to complete interior environments, our capabilities bring together the skills and services needed to transform spaces.',
    'Bespoke kitchen design, cabinetry and installation.',
    'Custom storage solutions designed around individual spaces.',
    'Precision cutting, shaping and detailing for bespoke applications.',
    'Custom furniture for residential and commercial environments.',
    'Interior solutions that bring furniture, finishes and spaces together.',
    // 05 — Closing
    "Whether you're planning a new interior, looking for bespoke furniture or exploring a complete fit-out, we'd be glad to hear about your project.",
  ]
  const copy = await page.evaluate((lines) => {
    const clean = (s) => s.replace(/\s+/g, ' ').replace(/[\u2018\u2019]/g, "'").trim()
    const text = clean(document.body.textContent)
    return lines.map((line) => ({ line: line.slice(0, 56), ok: text.includes(clean(line)) }))
  }, requiredCopy)
  for (const item of copy) assert(item.ok, `approved copy present: "${item.line}…"`)
  assert(!info.hasYear, 'no founding year (1984/1988) anywhere on About page')
  assert(info.exploreText === 'EXPLORE OUR WORK' && info.exploreArrowSvg, `hero CTA label rendered exactly with decorative SVG arrow (${info.exploreText})`)
  assert(info.closingText === 'START A CONVERSATION' && info.closingArrowSvg, `closing CTA label rendered exactly with decorative SVG arrow (${info.closingText})`)

  // Numbers on principles/capabilities.
  const nums = await page.evaluate(() => ({
    principles: Array.from(document.querySelectorAll('.defines__num')).map((n) => n.textContent.replace(/\s+/g, ' ').trim()),
    caps: Array.from(document.querySelectorAll('.cap__num')).map((n) => n.textContent.trim()),
    capsOrderedList: document.querySelector('.caps__list')?.tagName,
  }))
  const principleNums = nums.principles.map((n) => (n.match(/\d+/) || [''])[0])
  assert(JSON.stringify(principleNums) === JSON.stringify(['01', '02', '03']), `principles numbered 01–03 (${JSON.stringify(nums.principles)})`)
  assert(JSON.stringify(nums.caps) === JSON.stringify(['01', '02', '03', '04', '05']), 'capabilities numbered 01–05')
  assert(nums.capsOrderedList === 'OL', 'capabilities use an ordered list')

  // Navigation + links.
  // Services is now a dedicated page (/services); the About nav reflects that.
  const headerExpected = [
    { text: 'About', href: '/about', current: 'page' },
    { text: 'Services', href: '/services', current: null },
    { text: 'Projects', href: '/projects', current: null },
    { text: 'Contact', href: '/contact', current: null },
  ]
  assert(JSON.stringify(info.headerLinks) === JSON.stringify(headerExpected), `About header nav hrefs + aria-current: ${JSON.stringify(info.headerLinks)}`)
  assert(info.brandHref === '/', 'About header brand links home (/)')
  assert(info.exploreHref === '/#projects', `Explore our work links to /#projects (${info.exploreHref})`)
  assert(info.closingHref === '/contact', `Closing CTA links to /contact (${info.closingHref})`)
  const footerNav = info.footerLinks.filter((l) => !l.href.startsWith('mailto:') && !l.href.startsWith('tel:'))
  assert(
    JSON.stringify(footerNav) ===
      JSON.stringify([
        { text: 'About', href: '/about' },
        { text: 'Services', href: '/services' },
        { text: 'Projects', href: '/projects' },
        { text: 'Contact', href: '/contact' },
        { text: 'Kitchens', href: '/services#kitchens' },
        { text: 'Wardrobes', href: '/services#wardrobes' },
        { text: 'CNC Services', href: '/services#cnc-services' },
        { text: 'Office Furniture', href: '/services#furniture' },
        { text: 'Interior Fit-outs', href: '/services#interior-fit-outs' },
        { text: 'Bespoke Furniture', href: '/services#furniture' },
      ]),
    `About footer navigation + service links point to real destinations (${JSON.stringify(footerNav)})`,
  )
  assert(
    info.footerLinks.slice(0, 3).map((l) => l.href).join(',') ===
      'mailto:info@renocon.biz,tel:+254202667770,tel:+254202667771',
    'footer contact links unchanged (info@ + both phone numbers)',
  )
  assert(info.allLinksNamed, `every link has an accessible name (${info.emptyLinks.join('; ')})`)
  assert(info.imgAltMissing === 0, 'every image has an alt attribute')
  assert(info.decorativeImgs === 5, `five small capability thumbnails are decorative alt="" inside aria-hidden wrappers (${info.decorativeImgs})`)
  assert(info.footerCount === 1, 'exactly one shared footer on About')
  assert(info.skipHref === '#main' && info.mainId === 'main', 'skip link targets #main')

  // Keyboard: skip link is the first tab stop and moves focus into main.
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

  // Compute styles behind focus ring on a keyboard-focused link.
  await page.locator('.site-header__brand').focus()
  await page.keyboard.press('Tab')
  const focusVisible = await page.evaluate(() => {
    const el = document.activeElement
    const cs = getComputedStyle(el)
    return { tag: el.tagName, outlineStyle: cs.outlineStyle, outlineWidth: cs.outlineWidth }
  })
  assert(focusVisible.outlineStyle !== 'none' && parseFloat(focusVisible.outlineWidth) >= 2, `keyboard focus ring visible on links (${JSON.stringify(focusVisible)})`)

  // CTA 1: Explore our work → homepage #projects.
  await page.locator('.about-intro .cta-link').click()
  await page.waitForURL((url) => url.pathname === '/' && url.hash === '#projects', { timeout: 8000 })
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(1500)
  const projectsLanding = await page.evaluate(() => ({
    path: location.pathname,
    hash: location.hash,
    title: document.title,
    top: Math.round(document.getElementById('projects').getBoundingClientRect().top),
    h1: document.querySelector('h1')?.textContent.replace(/\s+/g, ' ').trim(),
    headerLinks: Array.from(document.querySelectorAll('.site-header__nav a')).map((a) => ({
      text: a.textContent.trim(),
      href: a.getAttribute('href'),
      current: a.getAttribute('aria-current'),
    })),
    brandHref: document.querySelector('.site-header__brand')?.getAttribute('href'),
    footerAbout: Array.from(document.querySelectorAll('.enquiry__list a')).find((a) => a.textContent.trim() === 'About')?.getAttribute('href'),
    footerService: Array.from(document.querySelectorAll('.enquiry__list a')).find((a) => a.textContent.trim() === 'Kitchens')?.getAttribute('href'),
    aboutSectionExists: !!document.querySelector('#about'),
  }))
  assert(projectsLanding.path === '/' && projectsLanding.hash === '#projects', 'Explore our work lands on homepage /#projects')
  assert(projectsLanding.top >= 40 && projectsLanding.top <= 180, `homepage #projects anchored under header (top=${projectsLanding.top}px)`)
  assert(/Homepage redesign concept/i.test(projectsLanding.title), `homepage title restored on navigation (${projectsLanding.title})`)
  assert(projectsLanding.h1 === 'Spaces crafted with purpose.' || projectsLanding.h1?.length > 0, `homepage hero rendered (${projectsLanding.h1})`)
  assert(projectsLanding.headerLinks[0].href === '/about' && projectsLanding.headerLinks[0].current === null, 'homepage About nav links to /about without aria-current')
  assert(projectsLanding.headerLinks.slice(1).map((l) => l.href).join(',') === '/services,/projects,/contact', 'homepage nav: Services/Projects/Contact open dedicated pages')
  assert(projectsLanding.brandHref === '#top', 'homepage brand link remains #top')
  assert(projectsLanding.footerAbout === '/about' && projectsLanding.footerService === '/services#kitchens', 'homepage footer About → /about, Kitchens → /services#kitchens')

  // Header About link → /about (full page load), then refresh.
  await page.locator('.site-header__nav a[href="/about"]').click()
  await page.waitForURL((url) => url.pathname === '/about', { timeout: 8000 })
  await page.waitForLoadState('networkidle')
  assert((await page.locator('h1').innerText()).replace(/\s+/g, ' ').trim() === 'Spaces shaped by experience. Crafted with purpose.', 'header About link navigates homepage → /about')
  await page.reload({ waitUntil: 'networkidle' })
  assert((await page.locator('h1').count()) === 1 && /About/i.test(await page.title()), 'refresh on /about keeps About page rendered')

  // Contact header link + closing CTA → dedicated /contact page.
  await page.locator('.site-header__nav a[href="/contact"]').click()
  await page.waitForURL((url) => url.pathname === '/contact', { timeout: 8000 })
  await page.waitForFunction(() => !document.querySelector('.page-transition') && !document.documentElement.classList.contains('is-transitioning'), null, { timeout: 4000 })
  const contactLanding = await page.evaluate(() => ({
    path: location.pathname,
    title: document.title,
    form: !!document.querySelector('form'),
    h1: document.querySelector('h1')?.textContent.replace(/\s+/g, ' ').trim(),
  }))
  assert(contactLanding.path === '/contact' && contactLanding.form && /Contact/i.test(contactLanding.title), `About Contact nav opens the Contact page (${JSON.stringify(contactLanding)})`)
  await page.goto(ABOUT, { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(900)
  await page.locator('.closing').scrollIntoViewIfNeeded()
  await page.waitForTimeout(900)
  await page.locator('.closing__cta').click()
  await page.waitForURL((url) => url.pathname === '/contact', { timeout: 8000 })
  await page.waitForFunction(() => !document.querySelector('.page-transition') && !document.documentElement.classList.contains('is-transitioning'), null, { timeout: 4000 })
  const closingLanding = await page.evaluate(() => ({
    path: location.pathname,
    form: !!document.querySelector('form'),
    h1: document.querySelector('h1')?.textContent.replace(/\s+/g, ' ').trim(),
  }))
  assert(closingLanding.path === '/contact' && closingLanding.form, `Closing CTA opens the Contact page (${JSON.stringify(closingLanding)})`)

  // Header Services link → dedicated /services page.
  await page.locator('.site-header__nav a[href="/services"]').click()
  await page.waitForURL((url) => url.pathname === '/services', { timeout: 8000 })
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(1200)
  const servicesLanding = await page.evaluate(() => ({
    path: location.pathname,
    h1: document.querySelector('h1')?.textContent.replace(/\s+/g, ' ').trim(),
    title: document.title,
  }))
  assert(servicesLanding.path === '/services' && servicesLanding.h1 === 'Crafted interiors. Considered solutions.', `About Services nav opens the /services page (${JSON.stringify(servicesLanding)})`)

  // Direct trailing slash routes redirect and render.
  await page.goto(new URL('about/', BASE).href).catch(() => {})
  await page.waitForURL((url) => url.pathname === '/about', { timeout: 8000 })
  await page.waitForLoadState('networkidle')
  assert((await page.locator('h1').count()) === 1 && (await page.title()).includes('About'), '/about/ (trailing slash) redirects to /about and renders')
  await page.goto(new URL('contact/', BASE).href).catch(() => {})
  await page.waitForURL((url) => url.pathname === '/contact', { timeout: 8000 })
  await page.waitForLoadState('networkidle')
  assert((await page.locator('h1').count()) === 1 && (await page.title()).includes('Contact'), '/contact/ (trailing slash) redirects to /contact and renders')

  assert(errors.length === 0, `no console/page errors during functional navigation (${errors.join(' | ')})`)

  report.functional = { ...info, projectsLanding, contactLanding, closingLanding, servicesLanding, copyChecks: copy.length, errors }

  // Hover states (capabilities row + closing CTA + story image).
  await page.goto(ABOUT, { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)
  await page.evaluate(() => document.querySelector('.caps').scrollIntoView({ block: 'center', behavior: 'instant' }))
  await page.waitForTimeout(1200)
  const firstCap = page.locator('.cap').first()
  const capBefore = await firstCap.evaluate((el) => ({
    nameTransform: getComputedStyle(el.querySelector('.cap__name')).transform,
    overlayOpacity: getComputedStyle(el, '::before').opacity,
    thumbFilter: getComputedStyle(el.querySelector('.cap__thumb img')).filter,
    bg: getComputedStyle(el).backgroundColor,
  }))
  await firstCap.hover()
  await page.waitForTimeout(700)
  const capAfter = await firstCap.evaluate((el) => ({
    nameTransform: getComputedStyle(el.querySelector('.cap__name')).transform,
    overlayOpacity: getComputedStyle(el, '::before').opacity,
    thumbFilter: getComputedStyle(el.querySelector('.cap__thumb img')).filter,
    thumbTransform: getComputedStyle(el.querySelector('.cap__thumb img')).transform,
  }))
  assert(capAfter.nameTransform !== capBefore.nameTransform && capAfter.nameTransform.includes('10'), `capability row hover shifts name 10px (${capBefore.nameTransform} → ${capAfter.nameTransform})`)
  assert(capBefore.overlayOpacity === '0' && capAfter.overlayOpacity === '1', 'capability row hover reveals soft background wash')
  assert(capBefore.thumbFilter !== 'none' && capAfter.thumbFilter === 'none', 'capability row hover lifts image filter')
  await page.mouse.move(4, 4)

  await page.locator('.closing').scrollIntoViewIfNeeded()
  await page.waitForTimeout(1000)
  const cta = page.locator('.closing__cta')
  const ctaBefore = await cta.evaluate((el) => ({
    bg: getComputedStyle(el).backgroundColor,
    arrow: getComputedStyle(el.querySelector('.closing__cta-arrow')).transform,
  }))
  await cta.hover()
  await page.waitForTimeout(600)
  const ctaAfter = await cta.evaluate((el) => ({
    bg: getComputedStyle(el).backgroundColor,
    arrow: getComputedStyle(el.querySelector('.closing__cta-arrow')).transform,
  }))
  assert(ctaAfter.bg !== ctaBefore.bg, `closing CTA hover changes background (${ctaBefore.bg} → ${ctaAfter.bg})`)
  assert(ctaAfter.arrow !== ctaBefore.arrow, 'closing CTA hover nudges arrow')

  report.hover = { capBefore, capAfter, ctaBefore, ctaAfter }
  await context.close()
}

// ---------------------------------------------------------------------------
// 3. Mobile menu functional test (About page)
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
  await page.goto(ABOUT, { waitUntil: 'networkidle' })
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
  assert(openState.expanded === 'true' && openState.visibility === 'visible' && openState.inert === false, 'mobile: menu opens on About')
  assert(openState.activeText?.includes('About'), 'mobile: focus moves to first menu link')
  assert(openState.bodyLocked, 'mobile: body scroll locked while menu open')
  assert(
    JSON.stringify(openState.links) ===
      JSON.stringify([
        { text: 'About', href: '/about', current: 'page' },
        { text: 'Services', href: '/services', current: null },
        { text: 'Projects', href: '/projects', current: null },
        { text: 'Contact', href: '/contact', current: null },
      ]),
    `mobile: About menu links route correctly (${JSON.stringify(openState.links)})`,
  )
  assert(openState.brandHref === '/', 'mobile: menu brand links home')
  await page.screenshot({ path: `${OUT}/about-mobile-390-menu-open.png` })

  await page.keyboard.press('Escape')
  await page.waitForTimeout(700)
  const closed = await page.evaluate(() => ({
    expanded: document.querySelector('.menu-toggle').getAttribute('aria-expanded'),
    focusToggle: document.activeElement?.classList.contains('menu-toggle'),
    bodyLocked: document.body.classList.contains('menu-open'),
  }))
  assert(closed.expanded === 'false' && closed.focusToggle && !closed.bodyLocked, 'mobile: Escape closes menu and restores focus')

  await toggle.tap()
  await page.waitForTimeout(800)
  await page.locator('#mobile-menu .mobile-menu__nav a[href="/projects"]').tap()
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
  assert(afterNav.expanded === 'false' && afterNav.menuHidden === 'hidden' && !afterNav.bodyLocked, 'mobile: menu closes after tapping Projects')
  assert(afterNav.path === '/projects' && afterNav.h1 === 'Projects', `mobile: Projects link opens the Projects page (${afterNav.path}, ${afterNav.h1})`)
  assert(errors.length === 0, `mobile menu: no console/page errors (${errors.join(' | ')})`)
  report.mobileMenu = { openState, closed, afterNav, errors }
  await context.close()
}

// ---------------------------------------------------------------------------
// 4. Reduced motion (desktop)
// ---------------------------------------------------------------------------
{
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  const page = await context.newPage()
  await page.goto(ABOUT, { waitUntil: 'networkidle' })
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
      ctaTransition: getComputedStyle(document.querySelector('.closing__cta')).transitionDuration,
      capTransition: getComputedStyle(document.querySelector('.cap__name')).transitionDuration,
      imgRevealTransform: getComputedStyle(document.querySelector('.about-intro__media img')).transform,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }
  })
  assert(rm.hidden === 0 && rm.notMarked === 0, `reduced motion: all ${rm.total} reveal elements visible immediately`)
  assert(rm.scrollBehavior === 'auto', `reduced motion: smooth scrolling disabled (${rm.scrollBehavior})`)
  assert(
    rm.ctaTransition.endsWith('s') &&
      rm.capTransition.endsWith('s') &&
      parseFloat(rm.ctaTransition) <= 0.001 &&
      parseFloat(rm.capTransition) <= 0.001,
    `reduced motion: transitions collapsed (${rm.ctaTransition}, ${rm.capTransition})`,
  )
  assert(rm.scrollWidth === rm.innerWidth, 'reduced motion: no horizontal overflow')
  await page.screenshot({ path: `${OUT}/about-desktop-1440-reduced-motion.png` })
  report.reducedMotion = rm
  await context.close()
}

await browser.close()

report.summary = { checks, failures }
fs.writeFileSync(`${OUT}/about-qa-results.json`, JSON.stringify(report, null, 2))

console.log(`\n${checks - failures.length}/${checks} checks passed`)
if (failures.length) {
  console.log(`FAILURES (${failures.length}):`)
  for (const f of failures) console.log(` - ${f}`)
  process.exitCode = 1
} else {
  console.log('ALL ABOUT PAGE CHECKS PASSED')
}
