// Pure enquiry helpers shared by the Contact page.
//
// Nothing in this file touches the DOM, so the validation and message builders
// can be imported by tests or by any future form without a browser.

export const FIELD_ORDER = [
  'name',
  'email',
  'phone',
  'service',
  'budget',
  'location',
  'message',
]

const clean = (value) => String(value ?? '').trim()

export function normalisePhoneDigits(value) {
  return clean(value).replace(/\D/g, '')
}

export function validateEnquiry(values, options = {}) {
  const serviceOptions = Array.isArray(options.serviceOptions) ? options.serviceOptions : []
  const budgetOptions = Array.isArray(options.budgetOptions) ? options.budgetOptions : []

  const name = clean(values?.name)
  const email = clean(values?.email)
  const phone = clean(values?.phone)
  const service = clean(values?.service)
  const budget = clean(values?.budget)
  const location = clean(values?.location)
  const message = clean(values?.message)

  const errors = {}

  if (!name || name.length < 2) {
    errors.name = 'Please enter your full name.'
  } else if (name.length > 100) {
    errors.name = 'Please keep your name under 100 characters.'
  }

  if (!email) {
    errors.email = 'Please enter your email address.'
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254) {
    errors.email = 'Please enter a valid email address.'
  }

  const phoneDigits = normalisePhoneDigits(phone)
  if (!phone) {
    errors.phone = 'Please enter your phone number.'
  } else if (phoneDigits.length < 9 || phoneDigits.length > 15) {
    errors.phone = 'Please enter a valid phone number, including the country code if needed.'
  }

  if (!service) {
    errors.service = 'Please choose the service you’re interested in.'
  } else if (serviceOptions.length > 0 && !serviceOptions.includes(service)) {
    errors.service = 'Please choose a service from the list.'
  }

  if (budget && budgetOptions.length > 0 && !budgetOptions.includes(budget)) {
    errors.budget = 'Please choose a budget range from the list.'
  }

  if (location.length > 120) {
    errors.location = 'Please keep the location under 120 characters.'
  }

  if (!message) {
    errors.message = 'Please tell us a little about your project.'
  } else if (message.length < 20) {
    errors.message = 'Please add a little more detail (at least 20 characters).'
  } else if (message.length > 1200) {
    errors.message = 'Please keep your message under 1,200 characters.'
  }

  return errors
}

export function buildEnquiryText(values) {
  const budget = clean(values?.budget)
  const location = clean(values?.location)

  return [
    'New enquiry — Renocon website',
    '',
    `Name: ${clean(values?.name)}`,
    `Email: ${clean(values?.email)}`,
    `Phone: ${clean(values?.phone)}`,
    `Service: ${clean(values?.service)}`,
    `Estimated budget: ${budget || 'Not provided'}`,
    `Project location: ${location || 'Not provided'}`,
    '',
    'Project details:',
    clean(values?.message),
  ].join('\n')
}

export function buildMailtoUrl(values, to) {
  const subject = `Website enquiry — ${clean(values?.service)} — ${clean(values?.name)}`
  return `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(buildEnquiryText(values))}`
}

export function buildWhatsAppUrl(values, number) {
  const digits = normalisePhoneDigits(number)
  if (!/^[1-9]\d{7,14}$/.test(digits)) return ''
  return `https://wa.me/${digits}?text=${encodeURIComponent(buildEnquiryText(values))}`
}

export function buildEnquiryPayload(values, now = new Date()) {
  return {
    name: clean(values?.name),
    email: clean(values?.email),
    phone: clean(values?.phone),
    service: clean(values?.service),
    budget: clean(values?.budget),
    location: clean(values?.location),
    message: clean(values?.message),
    source: 'renocon-website-contact',
    page: 'contact',
    submittedAt: now instanceof Date ? now.toISOString() : String(now),
  }
}
