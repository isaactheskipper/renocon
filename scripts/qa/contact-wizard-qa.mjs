// Contact wizard QA — mobile-only 3-step enquiry form (≤640px).
//   PLAYWRIGHT_MODULE=/home/isaac/moiteagirls/node_modules/playwright/index.mjs \
//     node scripts/qa/contact-wizard-qa.mjs
//
// Verifies the step-by-step wizard on phones (393 / 375 / 360), that tablet
// (768) and desktop (1280) keep the unchanged full form, per-step validation,
// back/forward value preservation, Enter-to-continue, duplicate-submission
// lock, both submission options, and horizontal overflow at every width.
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
import fs from 'node:fs'

const BASE = process.env.BASE_URL || 'http://localhost:4173/'
const OUT = new URL('../../screenshots/', import.meta.url).pathname
fs.mkdirSync(OUT, { recursive: true })

const results = {
  startedAt: new Date().toISOString(),
  base: BASE,
  checks: [],
  viewports: {},
  screenshots: [],
  notes: [],
}

let failures = 0
function check(scope, name, pass, detail) {
  const entry = { scope, name, pass: Boolean(pass), detail }
  results.checks.push(entry)
  if (!pass) {
    failures += 1
    console.error(`FAIL [${scope}] ${name}: ${JSON.stringify(detail).slice(0, 600)}`)
  } else {
    console.log(`ok   [${scope}] ${name}`)
  }
  return Boolean(pass)
}
function note(msg) {
  results.notes.push(msg)
  console.log(`NOTE: ${msg}`)
}

const CONTACT_URL = new URL('contact/', BASE).href

const browser = await chromium.launch()

async function newPage(width, height) {
  const context = await browser.newContext({ viewport: { width, height } })
  const page = await context.newPage()
  page.on('pageerror', (err) => note(`pageerror @${width}px: ${err.message}`))
  await page.goto(CONTACT_URL, { waitUntil: 'networkidle' })
  await page.evaluate(() => document.querySelector('.contact-form__sheet')?.scrollIntoView())
  await page.waitForTimeout(400)
  return { context, page }
}

const fillStep1 = async (page) => {
  await page.fill('#enquiry-name', 'QA Tester')
  await page.fill('#enquiry-email', 'qa@example.com')
  await page.fill('#enquiry-phone', '+254 700 111 222')
}

// ---------------------------------------------------------------------------
// Phone viewports — full wizard walkthrough
// ---------------------------------------------------------------------------
for (const width of [393, 375, 360]) {
  const scope = `${width}px`
  const { context, page } = await newPage(width, 851)

  // Wizard is present; only step 1 fields are rendered.
  const step1 = await page.evaluate(() => ({
    wizard: Boolean(document.querySelector('.contact-wizard')),
    progress: Array.from(document.querySelectorAll('.contact-steps__num')).map((n) =>
      n.textContent.trim(),
    ),
    activeItem: document.querySelector('.contact-steps__item.is-active')
      ? document.querySelector('.contact-steps__item.is-active').textContent.trim()
      : null,
    visibleFields: Array.from(document.querySelectorAll('.contact-field')).map((f) =>
      f.querySelector('label')?.textContent.replace(/\s+/g, ' ').trim(),
    ),
    stepTitle: document.querySelector('.contact-step__title')?.textContent.trim(),
    stepCount: document.querySelector('.contact-step__count')?.textContent.trim(),
    legends: Array.from(document.querySelectorAll('.contact-fieldset legend')).map((l) =>
      l.textContent.trim(),
    ),
    overflowX: document.documentElement.scrollWidth - window.innerWidth,
  }))
  check(scope, 'wizard rendered', step1.wizard)
  check(scope, 'progress shows 01 02 03', step1.progress.join(' ') === '01 02 03', step1.progress)
  check(scope, 'step 01 active', /01/.test(step1.activeItem || ''), step1.activeItem)
  check(
    scope,
    'step 1 shows only name/email/phone',
    step1.visibleFields.length === 3 &&
      step1.visibleFields.some((t) => /Full name/.test(t)) &&
      step1.visibleFields.some((t) => /Email/.test(t)) &&
      step1.visibleFields.some((t) => /Phone/.test(t)),
    step1.visibleFields,
  )
  check(scope, 'step 1 title', /Your details/.test(step1.stepTitle || ''), step1.stepTitle)
  check(scope, 'step counter', step1.stepCount === 'Step 1 of 3', step1.stepCount)
  check(scope, 'no horizontal overflow', step1.overflowX <= 0, step1.overflowX)
  await page.screenshot({ path: `${OUT}contact-wizard-${width}-step1.png`, fullPage: false })

  // Continue with empty fields → inline errors + summary, stays on step 1.
  await page.click('.contact-step-nav__next')
  await page.waitForTimeout(250)
  const invalid = await page.evaluate(() => ({
    errors: Array.from(document.querySelectorAll('.contact-error')).map((e) => e.textContent.trim()),
    summary: document.querySelector('.contact-errors')?.textContent.replace(/\s+/g, ' ').trim() || null,
    stillStep1: Boolean(document.querySelector('.contact-step__count')) &&
      document.querySelector('.contact-step__count').textContent.trim() === 'Step 1 of 3',
    invalidCount: document.querySelectorAll('[aria-invalid="true"]').length,
  }))
  check(scope, 'empty continue blocked with 3 inline errors', invalid.errors.length === 3, invalid.errors)
  check(scope, 'error summary shown', Boolean(invalid.summary), invalid.summary)
  check(scope, 'stays on step 1', invalid.stillStep1)
  check(scope, 'aria-invalid set on fields', invalid.invalidCount === 3, invalid.invalidCount)

  // Fill step 1 → Continue → step 2.
  await fillStep1(page)
  await page.click('.contact-step-nav__next')
  await page.waitForTimeout(350)
  const step2 = await page.evaluate(() => ({
    stepCount: document.querySelector('.contact-step__count')?.textContent.trim(),
    title: document.querySelector('.contact-step__title')?.textContent.trim(),
    fields: Array.from(document.querySelectorAll('.contact-field')).map((f) =>
      f.querySelector('label')?.textContent.replace(/\s+/g, ' ').trim(),
    ),
    focus: document.activeElement?.className || '',
    activeProgress: document.querySelector('.contact-steps__item.is-active')
      ? document.querySelector('.contact-steps__item.is-active').textContent.trim()
      : null,
    doneProgress: document.querySelectorAll('.contact-steps__item.is-done').length,
    overflowX: document.documentElement.scrollWidth - window.innerWidth,
  }))
  check(scope, 'advanced to step 2', step2.stepCount === 'Step 2 of 3', step2.stepCount)
  check(scope, 'step 2 title', /Your project/.test(step2.title || ''), step2.title)
  check(
    scope,
    'step 2 shows service/budget/location only',
    step2.fields.length === 3 &&
      step2.fields.some((t) => /Service required/.test(t)) &&
      step2.fields.some((t) => /Estimated budget/.test(t)) &&
      step2.fields.some((t) => /Project location/.test(t)),
    step2.fields,
  )
  check(scope, 'focus moved to step title', /contact-step__title/.test(step2.focus), step2.focus)
  check(scope, 'progress: 02 active, 01 done', /02/.test(step2.activeProgress || '') && step2.doneProgress === 1, {
    activeProgress: step2.activeProgress,
    doneProgress: step2.doneProgress,
  })
  check(scope, 'no horizontal overflow on step 2', step2.overflowX <= 0, step2.overflowX)
  await page.screenshot({ path: `${OUT}contact-wizard-${width}-step2.png`, fullPage: false })

  // Back → step 1 with values preserved.
  await page.click('.contact-step-nav__back')
  await page.waitForTimeout(350)
  const backValues = await page.evaluate(() => ({
    stepCount: document.querySelector('.contact-step__count')?.textContent.trim(),
    name: document.getElementById('enquiry-name')?.value,
    email: document.getElementById('enquiry-email')?.value,
    phone: document.getElementById('enquiry-phone')?.value,
  }))
  check(scope, 'back returns to step 1', backValues.stepCount === 'Step 1 of 3', backValues.stepCount)
  check(
    scope,
    'values preserved going back',
    backValues.name === 'QA Tester' &&
      backValues.email === 'qa@example.com' &&
      backValues.phone === '+254 700 111 222',
    backValues,
  )

  // Forward again, complete step 2, reach step 3.
  await page.click('.contact-step-nav__next')
  await page.waitForTimeout(300)
  await page.selectOption('#enquiry-service', 'Kitchens')
  await page.selectOption('#enquiry-budget', 'KES 200,000 – 500,000')
  await page.fill('#enquiry-location', 'Karen, Nairobi')
  await page.click('.contact-step-nav__next')
  await page.waitForTimeout(350)
  const step3 = await page.evaluate(() => ({
    stepCount: document.querySelector('.contact-step__count')?.textContent.trim(),
    title: document.querySelector('.contact-step__title')?.textContent.trim(),
    hasMessage: Boolean(document.getElementById('enquiry-message')),
    hasSubmit: Boolean(document.querySelector('.contact-actions .contact-submit')),
    submitLabel: document.querySelector('.contact-actions .contact-submit span')?.textContent.trim(),
    hasWhatsApp: Boolean(document.querySelector('.contact-actions .contact-whatsapp')),
    hasCopy: Boolean(document.querySelector('.contact-actions .contact-copy')),
    hasBack: Boolean(document.querySelector('.contact-step-nav__back')),
    hasContinue: Boolean(document.querySelector('.contact-step-nav__next')),
    help: Boolean(document.querySelector('.contact-form__help')),
    privacy: Boolean(document.querySelector('.contact-form__privacy')),
    overflowX: document.documentElement.scrollWidth - window.innerWidth,
  }))
  check(scope, 'advanced to step 3', step3.stepCount === 'Step 3 of 3', step3.stepCount)
  check(scope, 'step 3 title', /Project brief/.test(step3.title || ''), step3.title)
  check(scope, 'message field on step 3', step3.hasMessage)
  check(scope, 'submission actions on final step', step3.hasSubmit && step3.hasWhatsApp && step3.hasCopy, step3)
  check(scope, 'submit label is mailto draft (no endpoint)', /Open email draft/i.test(step3.submitLabel || ''), step3.submitLabel)
  check(scope, 'back button on step 3, no continue', step3.hasBack && !step3.hasContinue)
  check(scope, 'help + privacy on final step', step3.help && step3.privacy)
  check(scope, 'no horizontal overflow on step 3', step3.overflowX <= 0, step3.overflowX)
  await page.screenshot({ path: `${OUT}contact-wizard-${width}-step3.png`, fullPage: false })

  // Step 3 validation: empty message blocks submission.
  await page.click('.contact-actions .contact-submit')
  await page.waitForTimeout(250)
  const msgBlocked = await page.evaluate(() => ({
    errors: Array.from(document.querySelectorAll('.contact-error')).map((e) => e.textContent.trim()),
    stillStep3: document.querySelector('.contact-step__count')?.textContent.trim() === 'Step 3 of 3',
    success: Boolean(document.querySelector('.contact-success')),
  }))
  check(scope, 'empty message blocks submit', msgBlocked.errors.length === 1 && msgBlocked.stillStep3, msgBlocked)
  check(scope, 'no success message on failure', !msgBlocked.success)

  // Fill message, then walk back to prove every step's values survive.
  await page.fill('#enquiry-message', 'A bespoke kitchen island and fitted pantry for a Karen family home.')

  await page.click('.contact-step-nav__back')
  await page.waitForTimeout(300)
  const step2Back = await page.evaluate(() => ({
    stepCount: document.querySelector('.contact-step__count')?.textContent.trim(),
    service: document.getElementById('enquiry-service')?.value,
    budget: document.getElementById('enquiry-budget')?.value,
    location: document.getElementById('enquiry-location')?.value,
  }))
  check(
    scope,
    'step 2 values preserved going back',
    step2Back.stepCount === 'Step 2 of 3' &&
      step2Back.service === 'Kitchens' &&
      step2Back.budget === 'KES 200,000 – 500,000' &&
      step2Back.location === 'Karen, Nairobi',
    step2Back,
  )

  await page.click('.contact-step-nav__back')
  await page.waitForTimeout(300)
  const step1Back = await page.evaluate(() => ({
    stepCount: document.querySelector('.contact-step__count')?.textContent.trim(),
    name: document.getElementById('enquiry-name')?.value,
    email: document.getElementById('enquiry-email')?.value,
    phone: document.getElementById('enquiry-phone')?.value,
  }))
  check(
    scope,
    'step 1 values preserved going back',
    step1Back.stepCount === 'Step 1 of 3' &&
      step1Back.name === 'QA Tester' &&
      step1Back.email === 'qa@example.com' &&
      step1Back.phone === '+254 700 111 222',
    step1Back,
  )

  // Forward again — the step 3 message must still be there.
  await page.click('.contact-step-nav__next')
  await page.waitForTimeout(300)
  await page.click('.contact-step-nav__next')
  await page.waitForTimeout(300)
  const messageBack = await page.evaluate(() => ({
    stepCount: document.querySelector('.contact-step__count')?.textContent.trim(),
    message: document.getElementById('enquiry-message')?.value,
  }))
  check(
    scope,
    'step 3 message preserved through back/forward',
    messageBack.stepCount === 'Step 3 of 3' &&
      messageBack.message === 'A bespoke kitchen island and fitted pantry for a Karen family home.',
    messageBack,
  )

  await page.click('.contact-actions .contact-submit')
  await page.waitForTimeout(400)
  const emailDraft = await page.evaluate(() => ({
    status: document.querySelector('.contact-status:not(.contact-status--error)')?.textContent.replace(/\s+/g, ' ').trim() || null,
    success: Boolean(document.querySelector('.contact-success')),
  }))
  check(scope, 'email draft initiated (status shown)', /email app should open/i.test(emailDraft.status || ''), emailDraft.status)
  check(scope, 'no false success message', !emailDraft.success)

  // Duplicate-submission lock: a second immediate submit must not stack states.
  await page.click('.contact-actions .contact-submit')
  await page.waitForTimeout(200)
  const dup = await page.evaluate(() => ({
    statusCount: document.querySelectorAll('.contact-status').length,
    success: Boolean(document.querySelector('.contact-success')),
  }))
  check(scope, 'duplicate submit locked', dup.statusCount === 1 && !dup.success, dup)

  // WhatsApp option on the final step. Wait out the 1200ms duplicate-action
  // lock set by the email submit above, or the click is correctly ignored.
  await page.waitForTimeout(1300)
  await page.click('.contact-actions .contact-whatsapp')
  await page.waitForTimeout(400)
  const wa = await page.evaluate(() => ({
    status: Array.from(document.querySelectorAll('.contact-status')).map((s) =>
      s.textContent.replace(/\s+/g, ' ').trim(),
    ),
  }))
  check(
    scope,
    'whatsapp flow initiates with fallback status',
    wa.status.some((t) => /WhatsApp should open|isn’t available/i.test(t)),
    wa.status,
  )

  // Enter key advances steps (form submit == continue on steps 1–2).
  await page.reload({ waitUntil: 'networkidle' })
  await page.evaluate(() => document.querySelector('.contact-form__sheet')?.scrollIntoView())
  await page.waitForTimeout(300)
  await fillStep1(page)
  await page.focus('#enquiry-phone')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(350)
  const enterAdvance = await page.evaluate(
    () => document.querySelector('.contact-step__count')?.textContent.trim(),
  )
  check(scope, 'Enter key continues to step 2', enterAdvance === 'Step 2 of 3', enterAdvance)

  await context.close()
  results.viewports[width] = 'pass'
}

// ---------------------------------------------------------------------------
// Tablet 768px — unchanged full form (wizard must not appear)
// ---------------------------------------------------------------------------
{
  const { context, page } = await newPage(768, 1024)
  const info = await page.evaluate(() => ({
    wizard: Boolean(document.querySelector('.contact-wizard')),
    progress: Boolean(document.querySelector('.contact-steps')),
    legends: Array.from(document.querySelectorAll('.contact-fieldset__legend')).map((l) =>
      l.textContent.trim(),
    ),
    allFields: document.querySelectorAll('.contact-field').length,
    cols: getComputedStyle(document.querySelector('.contact-fields')).gridTemplateColumns.split(' ').length,
    overflowX: document.documentElement.scrollWidth - window.innerWidth,
  }))
  check('768px', 'no wizard on tablet', !info.wizard && !info.progress)
  check('768px', 'original legends intact', info.legends.join('|') === '01 — Your details|02 — Your project', info.legends)
  check('768px', 'all 7 fields visible', info.allFields === 7, info.allFields)
  check('768px', 'two-column field grid kept', info.cols === 2, info.cols)
  check('768px', 'no horizontal overflow', info.overflowX <= 0, info.overflowX)
  await page.screenshot({ path: `${OUT}contact-wizard-768-fullform.png`, fullPage: false })
  await context.close()
}

// ---------------------------------------------------------------------------
// Desktop 1280px — unchanged full form + normal submission behaviour
// ---------------------------------------------------------------------------
{
  const { context, page } = await newPage(1280, 900)
  const info = await page.evaluate(() => ({
    wizard: Boolean(document.querySelector('.contact-wizard')),
    legends: Array.from(document.querySelectorAll('.contact-fieldset__legend')).map((l) =>
      l.textContent.trim(),
    ),
    allFields: document.querySelectorAll('.contact-field').length,
    submitLabel: document.querySelector('.contact-actions .contact-submit span')?.textContent.trim(),
    continueBtn: Boolean(document.querySelector('.contact-step-nav__next')),
    overflowX: document.documentElement.scrollWidth - window.innerWidth,
  }))
  check('1280px', 'no wizard on desktop', !info.wizard && !info.continueBtn)
  check('1280px', 'original legends intact', info.legends.join('|') === '01 — Your details|02 — Your project', info.legends)
  check('1280px', 'all 7 fields visible', info.allFields === 7, info.allFields)
  check('1280px', 'submit label unchanged', /Open email draft/i.test(info.submitLabel || ''), info.submitLabel)
  check('1280px', 'no horizontal overflow', info.overflowX <= 0, info.overflowX)

  // Full-form validation still works on desktop.
  await page.click('.contact-actions .contact-submit')
  await page.waitForTimeout(250)
  const desktopErrors = await page.evaluate(() => ({
    errors: document.querySelectorAll('.contact-error').length,
    summary: Boolean(document.querySelector('.contact-errors')),
  }))
  check('1280px', 'full-form validation intact', desktopErrors.errors === 5 && desktopErrors.summary, desktopErrors)
  await page.screenshot({ path: `${OUT}contact-wizard-1280-fullform.png`, fullPage: false })
  await context.close()
}

await browser.close()

results.failures = failures
results.finishedAt = new Date().toISOString()
fs.writeFileSync(new URL('../../screenshots/contact-wizard-qa.json', import.meta.url), JSON.stringify(results, null, 2))

console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : `${failures} FAILURES`}`)
process.exit(failures === 0 ? 0 : 1)
