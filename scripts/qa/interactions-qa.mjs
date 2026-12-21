const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')

const BASE = 'http://localhost:4173/'
const OUT = new URL('../../screenshots/', import.meta.url).pathname
const browser = await chromium.launch()
const results = {}
const assert = (cond, msg) => {
  if (!cond) throw new Error('ASSERT FAILED: ' + msg)
}

// ---------------------------------------------------------------- Desktop
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  const errors = []
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.goto(BASE, { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(1500)

  // Links audit
  const links = await page.evaluate(() =>
    Array.from(document.querySelectorAll('a[href]')).map((a) => {
      const href = a.getAttribute('href')
      const hash = href.startsWith('#') ? href : href.startsWith('/#') ? href.slice(1) : null
      return {
        href,
        text: a.textContent.trim().replace(/\s+/g, ' ').slice(0, 48),
        visible: !!(a.offsetWidth || a.offsetHeight),
        targetExists: hash ? !!document.querySelector(hash) : null,
      }
    }),
  )
  const badLinks = links.filter(
    (l) =>
      !l.href ||
      l.href === '#' ||
      l.targetExists === false ||
      !(
        /^(#|mailto:|tel:)/.test(l.href) ||
        l.href === '/about' ||
        l.href === '/services' ||
        l.href === '/projects' ||
        l.href === '/contact' ||
        /^\/#[a-z-]+$/.test(l.href) ||
        /^\/services#[a-z-]+$/.test(l.href)
      ),
  )
  assert(badLinks.length === 0, 'bad links: ' + JSON.stringify(badLinks))

  // Gallery keyboard + buttons
  const live = () => page.locator('.gallery .sr-only').innerText()
  assert((await live()).startsWith('Project 1 of 6: White handleless kitchen'), 'initial live')
  await page.locator('.gallery__controls .circle-btn').nth(1).click()
  await page.waitForTimeout(300)
  assert((await live()).startsWith('Project 2 of 6: Open-plan workspace'), 'next click')
  assert((await page.locator('.gallery__count').innerText()).replace(/\s+/g, ' ') === '02 / 06', 'count 02')
  await page.locator('.gallery__controls .circle-btn').nth(1).focus()
  await page.keyboard.press('ArrowRight')
  await page.waitForTimeout(200)
  assert((await live()).startsWith('Project 3 of 6: Open-plan office'), 'ArrowRight')
  await page.keyboard.press('ArrowLeft')
  await page.waitForTimeout(200)
  assert((await live()).startsWith('Project 2 of 6'), 'ArrowLeft')
  await page.keyboard.press('Home')
  await page.keyboard.press('ArrowLeft')
  await page.waitForTimeout(200)
  assert((await live()).startsWith('Project 6 of 6: Reception desk & joinery'), 'wrap to 6')
  await page.waitForTimeout(900)
  await page.screenshot({ path: `${OUT}/desktop-1440-projects-slide6.png` })
  // active slide visible (opacity 1) and unique
  const slideState = await page.evaluate(() =>
    Array.from(document.querySelectorAll('.gallery__slide')).map((s) => ({
      active: s.classList.contains('is-active'),
      opacity: getComputedStyle(s).opacity,
      ariaHidden: s.getAttribute('aria-hidden'),
    })),
  )
  assert(slideState.filter((s) => s.active).length === 1, 'one active slide')
  assert(slideState[5].active && slideState[5].opacity === '1', 'slide 6 visible')
  assert(slideState[0].opacity !== '1', 'slide 1 hidden')

  // Floating thumb labels & click
  const floats = page.locator('.gallery__float')
  const floatCount = await floats.count()
  assert(floatCount === 5, '5 floating thumbs')
  for (let i = 0; i < floatCount; i++) {
    const float = page.locator('.gallery__float').nth(i)
    const label = await float.getAttribute('aria-label')
    const title = label.replace(/^Show /, '').split(' — ')[0]
    await float.click()
    await page.waitForTimeout(300)
    const text = await live()
    assert(text.includes(title), `float ${i} expected ${title} got ${text}`)
    assert(await page.locator('.gallery__feature').evaluate((el) => document.activeElement === el), 'focus moved to feature after float select')
  }
  await page.waitForTimeout(300)
  // keyboard activation of a floating thumb via Enter, then ArrowRight on feature
  const firstFloatLabel = await page.locator('.gallery__float').nth(0).getAttribute('aria-label')
  const firstFloatTitle = firstFloatLabel.replace(/^Show /, '').split(' — ')[0]
  await page.locator('.gallery__float').nth(0).focus()
  await page.keyboard.press('Enter')
  await page.waitForTimeout(250)
  assert((await live()).includes(firstFloatTitle), 'select via Enter on float')
  const idxBefore = await page.evaluate(() => {
    const m = document.querySelector('.gallery .sr-only').textContent.match(/Project (\d) of/)
    return m ? Number(m[1]) : 0
  })
  await page.keyboard.press('ArrowRight')
  await page.waitForTimeout(250)
  const idxAfter = await page.evaluate(() => {
    const m = document.querySelector('.gallery .sr-only').textContent.match(/Project (\d) of/)
    return m ? Number(m[1]) : 0
  })
  assert(idxAfter === (idxBefore % 6) + 1, `ArrowRight on feature ${idxBefore}->${idxAfter}`)

  // Services hover / focus preview
  await page.locator('#services').scrollIntoViewIfNeeded()
  await page.waitForTimeout(400)
  const serviceBtns = page.locator('.service')
  const nServices = await serviceBtns.count()
  assert(nServices === 7, '7 services')
  for (let i = 0; i < nServices; i++) {
    await serviceBtns.nth(i).hover()
    await page.waitForTimeout(120)
    const state = await page.evaluate(() => ({
      activeFrame: Array.from(document.querySelectorAll('.services__frame')).findIndex((f) =>
        f.classList.contains('is-active'),
      ),
      tag: document.querySelector('.services__tag')?.textContent.trim(),
      pressed: Array.from(document.querySelectorAll('.service')).findIndex(
        (b) => b.getAttribute('aria-pressed') === 'true',
      ),
    }))
    assert(state.activeFrame === i, `hover service ${i} frame = ${state.activeFrame}`)
    assert(state.pressed === i, `hover service ${i} pressed`)
    const svcNames = [
      'Kitchens',
      'Wardrobes',
      'CNC Services',
      'Office Furniture',
      'Interior Fit-outs',
      "Children's Furniture & Toys",
      'Bespoke Furniture',
    ]
    assert(state.tag === svcNames[i], `hover service ${i} tag=${state.tag}`)
  }
  await page.screenshot({ path: `${OUT}/desktop-1440-services-hover.png` })
  await serviceBtns.nth(4).focus()
  await page.waitForTimeout(150)
  const focusState = await page.evaluate(() => ({
    activeFrame: Array.from(document.querySelectorAll('.services__frame')).findIndex((f) =>
      f.classList.contains('is-active'),
    ),
    tag: document.querySelector('.services__tag')?.textContent.trim(),
  }))
  assert(focusState.activeFrame === 4 && focusState.tag === 'Interior Fit-outs', 'focus preview index 4')
  await serviceBtns.nth(2).click()
  await page.waitForTimeout(150)
  const tagAfterClick = (await page.locator('.services__tag').innerText()).trim()
  assert(tagAfterClick === 'CNC SERVICES', `click service 3 updates tag (got: ${JSON.stringify(tagAfterClick)})`)

  // Header nav + CTA anchors
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
  await page.waitForTimeout(300)
  await page.locator('.cta-link[href="#projects"]').click()
  await page.waitForTimeout(1100)
  const projTop = await page.evaluate(() => document.getElementById('projects').getBoundingClientRect().top)
  assert(projTop >= 60 && projTop <= 140, `projects anchor top=${projTop}`)
  // Header About link now opens the dedicated /about page (hash links stay in-page)
  await page.locator('.site-header__nav a[href="/about"]').waitFor({ state: 'visible' })
  await page.locator('.site-header__nav a[href="/about"]').click()
  await page.waitForURL((url) => url.pathname === '/about', { timeout: 8000 })
  await page.waitForLoadState('networkidle')
  const aboutH1 = (await page.locator('h1').innerText()).replace(/\s+/g, ' ').trim()
  assert(aboutH1 === 'Spaces shaped by experience. Crafted with purpose.', `header About link opens /about (h1=${aboutH1})`)
  assert((await page.title()).includes('About'), 'About page title set')
  await page.goto(BASE, { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(900)

  const contactLinks = await page.evaluate(() => ({
    mailto: Array.from(document.querySelectorAll('a[href^="mailto:"]')).map((a) => a.getAttribute('href')),
    tel: Array.from(document.querySelectorAll('a[href^="tel:"]')).map((a) => a.getAttribute('href')),
  }))
  assert(contactLinks.mailto.length >= 2 && contactLinks.mailto.every((h) => h === 'mailto:info@renocon.biz'), 'mailto links')
  assert(contactLinks.tel.includes('tel:+254202667770') && contactLinks.tel.includes('tel:+254202667771'), 'tel links')

  results.desktop = {
    linksCount: links.length,
    links: [...new Set(links.map((l) => l.href))],
    gallery: 'next/prev/arrow keys/Home/wrap/floats/Enter all OK',
    services: 'hover/focus/click preview OK for 7 services',
    anchors: { projectsTop: Math.round(projTop), aboutRoute: '/about', aboutH1 },
    contactLinks,
    errors,
  }
  await ctx.close()
}

// ---------------------------------------------------------------- Mobile menu + touch
{
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  })
  const page = await ctx.newPage()
  const errors = []
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.goto(BASE, { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(1500)

  const toggle = page.locator('.menu-toggle')
  assert((await toggle.getAttribute('aria-expanded')) === 'false', 'menu initially collapsed')
  const menuHidden = await page.locator('#mobile-menu').evaluate((el) => ({
    visibility: getComputedStyle(el).visibility,
    inert: el.inert,
  }))
  assert(menuHidden.visibility === 'hidden' && menuHidden.inert === true, 'closed menu inert/hidden')

  await toggle.tap()
  await page.waitForTimeout(900)
  assert((await toggle.getAttribute('aria-expanded')) === 'true', 'aria-expanded true')
  assert(await page.evaluate(() => document.activeElement?.textContent.includes('About')), 'focus on first menu link')
  assert(await page.evaluate(() => document.body.classList.contains('menu-open')), 'body menu-open')
  const openInfo = await page.locator('#mobile-menu').evaluate((el) => ({
    visibility: getComputedStyle(el).visibility,
    inert: el.inert,
    opacity: getComputedStyle(el).opacity,
    rect: el.getBoundingClientRect().toJSON(),
  }))
  assert(openInfo.visibility === 'visible' && openInfo.inert === false && openInfo.opacity === '1', 'open menu visible')
  await page.screenshot({ path: `${OUT}/mobile-390-menu-open.png` })

  // focus trap: Shift+Tab from the first menu focusable wraps to the last,
  // Tab from the last wraps back to the first, and Tab always stays inside.
  const focusables = page.locator('#mobile-menu a[href], #mobile-menu button')
  const nFocus = await focusables.count()
  await focusables.first().focus()
  await page.keyboard.press('Shift+Tab')
  const wrappedToLast = await page.evaluate(() => document.activeElement?.textContent.includes('+254 20 2667770'))
  assert(wrappedToLast, 'shift-tab from first wraps to last')
  await page.keyboard.press('Tab')
  const wrappedToFirst = await page.evaluate(() => document.activeElement === document.querySelector('.mobile-menu__brand'))
  assert(wrappedToFirst, 'tab from last wraps to first')
  for (let i = 0; i < nFocus + 2; i++) {
    await page.keyboard.press('Tab')
    const inside = await page.evaluate(() => document.getElementById('mobile-menu').contains(document.activeElement))
    assert(inside, 'focus stays inside menu')
  }
  await page.locator('#mobile-menu a[href="/projects"]').focus()
  await page.screenshot({ path: `${OUT}/mobile-390-menu-focus.png` })

  // Escape closes and restores focus
  await page.keyboard.press('Escape')
  await page.waitForTimeout(700)
  assert((await toggle.getAttribute('aria-expanded')) === 'false', 'esc closes aria-expanded')
  assert(
    await page.evaluate(() => document.activeElement?.classList.contains('menu-toggle')),
    'focus restored to toggle after Esc',
  )
  assert(!(await page.evaluate(() => document.body.classList.contains('menu-open'))), 'body class removed')

  // Reopen, click Services link -> menu closes + navigates to the /services page
  await toggle.tap()
  await page.waitForTimeout(700)
  await page.locator('#mobile-menu a[href="/services"]').tap()
  await page.waitForURL((url) => url.pathname === '/services', { timeout: 8000 })
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(900)
  assert((await toggle.getAttribute('aria-expanded')) === 'false', 'link click closes menu')
  const svcH1 = (await page.locator('h1').innerText()).replace(/\s+/g, ' ').trim()
  assert(svcH1 === 'Crafted interiors. Considered solutions.', `mobile Services link opens the Services page (h1=${svcH1})`)
  // Return to the homepage for the remaining mobile checks.
  await page.goto(BASE, { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(1200)

  // Gallery in mobile: rail thumbnails + controls
  await page.locator('#projects').scrollIntoViewIfNeeded()
  await page.waitForTimeout(700)
  const railCount = await page.locator('.gallery__thumb').count()
  assert(railCount === 6, '6 mobile rail thumbs')
  await page.locator('.gallery__thumb').nth(3).tap()
  await page.waitForTimeout(900)
  assert(
    (await page.locator('.gallery .sr-only').innerText()).startsWith('Project 4 of 6: Fitted wardrobe'),
    'rail thumb 4',
  )
  const activeThumb = await page.locator('.gallery__thumb.is-active').getAttribute('aria-label')
  assert(activeThumb.startsWith('Show Fitted wardrobe'), 'active thumb aria-current')
  assert(
    (await page.locator('.gallery__thumb.is-active').getAttribute('aria-current')) === 'true',
    'aria-current true',
  )
  await page.screenshot({ path: `${OUT}/mobile-390-projects-slide4.png` })
  await page.locator('.gallery__controls .circle-btn').nth(1).tap()
  await page.waitForTimeout(900)
  assert(
    (await page.locator('.gallery .sr-only').innerText()).startsWith('Project 5 of 6: Sculpted wall panels'),
    'mobile next',
  )
  // Swipe left on feature (touch events synthesized on the .gallery container)
  const box = await page.locator('.gallery__feature').boundingBox()
  const swipe = async (fromX, toX) => {
    await page.evaluate(
      ({ fromX, toX, y }) => {
        const target = document.querySelector('.gallery')
        const mk = (type, x) => {
          const t = new Touch({ identifier: 7, target, clientX: x, clientY: y })
          return new TouchEvent(type, {
            bubbles: true,
            cancelable: true,
            touches: type === 'touchend' ? [] : [t],
            targetTouches: type === 'touchend' ? [] : [t],
            changedTouches: [t],
          })
        }
        target.dispatchEvent(mk('touchstart', fromX))
        target.dispatchEvent(mk('touchend', toX))
      },
      { fromX, toX, y: box.y + box.height / 2 },
    )
    await page.waitForTimeout(400)
  }
  await swipe(box.x + box.width * 0.8, box.x + box.width * 0.2)
  assert(
    (await page.locator('.gallery .sr-only').innerText()).startsWith('Project 6 of 6'),
    'swipe left advances',
  )
  await swipe(box.x + box.width * 0.2, box.x + box.width * 0.8)
  assert(
    (await page.locator('.gallery .sr-only').innerText()).startsWith('Project 5 of 6'),
    'swipe right goes back',
  )

  // Services tap active
  await page.locator('#services').scrollIntoViewIfNeeded()
  await page.waitForTimeout(600)
  await page.locator('.service').nth(2).tap()
  await page.waitForTimeout(300)
  const mobileSvc = await page.evaluate(() => ({
    pressedIndex: Array.from(document.querySelectorAll('.service')).findIndex(
      (b) => b.getAttribute('aria-pressed') === 'true',
    ),
    thumbVisible: getComputedStyle(document.querySelector('.service__thumb')).display,
  }))
  assert(mobileSvc.pressedIndex === 2 && mobileSvc.thumbVisible !== 'none', 'mobile service tap + thumbnails')
  await page.screenshot({ path: `${OUT}/mobile-390-services-active.png` })

  results.mobile = {
    menu: 'open/focus/Esc/trap/link-nav OK',
    gallery: 'rail thumbs, next, swipe L/R OK',
    services: mobileSvc,
    focusableCount: nFocus,
    errors,
  }
  await ctx.close()
}

// ---------------------------------------------------------------- Tablet menu open screenshot
{
  const ctx = await browser.newContext({ viewport: { width: 834, height: 1112 } })
  const page = await ctx.newPage()
  await page.goto(BASE, { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(1200)
  const toggle = page.locator('.menu-toggle')
  assert(await toggle.isVisible(), 'tablet menu toggle visible')
  assert(!(await page.locator('.site-header__nav').isVisible()), 'tablet desktop nav hidden')
  await toggle.click()
  await page.waitForTimeout(900)
  await page.screenshot({ path: `${OUT}/tablet-834-menu-open.png` })
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  await ctx.close()
}

// ---------------------------------------------------------------- Overflow sweep
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  await page.goto(BASE, { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)
  const widths = [320, 360, 390, 430, 600, 768, 834, 900, 1024, 1180, 1280, 1366, 1440, 1920]
  const out = []
  for (const w of widths) {
    await page.setViewportSize({ width: w, height: 900 })
    await page.waitForTimeout(350)
    const info = await page.evaluate(() => {
      const vw = window.innerWidth
      const offenders = []
      for (const el of document.querySelectorAll('body *')) {
        if (el.closest('.gallery__rail') || el.closest('.mobile-menu') || el.classList.contains('skip-link')) continue
        const cs = getComputedStyle(el)
        if (cs.visibility === 'hidden' || cs.display === 'none') continue
        const r = el.getBoundingClientRect()
        if (r.width === 0 || r.height === 0) continue
        if (r.right > vw + 1 || r.left < -1) {
          offenders.push(`${el.tagName}.${String(el.className).slice(0, 40)} [${Math.round(r.left)}..${Math.round(r.right)}]`)
        }
      }
      const navInfo = {
        desktopNav: getComputedStyle(document.querySelector('.site-header__nav')).display,
        toggle: getComputedStyle(document.querySelector('.menu-toggle')).display,
        floatVisible: getComputedStyle(document.querySelector('.gallery__floats')).display,
      }
      return {
        scrollWidth: document.documentElement.scrollWidth,
        vw,
        offenders: offenders.slice(0, 8),
        navInfo,
        wordmarkW: Math.round(document.querySelector('.enquiry__wordmark svg').getBoundingClientRect().width),
        panelW: Math.round(document.querySelector('.enquiry__panel').getBoundingClientRect().width),
      }
    })
    out.push({ width: w, ...info })
  }
  results.overflowSweep = out
  await ctx.close()
}

console.log(JSON.stringify(results, null, 2))
await browser.close()
