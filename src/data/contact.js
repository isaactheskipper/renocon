// Contact page configuration.
//
// Verified public details (renocon.biz, checked 2026-12-22):
// - info@renocon.biz
// - +254 20 2667770 / +254 20 2667771
// - 5 Bandari Road, Nairobi South, Nairobi, Kenya
// - P.O. Box 33167 – 00600, Nairobi
// - WhatsApp +254 721 848498 (https://wa.me/254721848498), published in the
//   header/footer of every page on renocon.biz.
//
// WhatsApp caveat: the official site labels the link only as a generic social
// link, and the wa.me profile resolves to “Divyesh Patel”. Confirm with
// Renocon that +254 721 848498 is the intended enquiries line before a public
// launch. If it is not confirmed, remove the WhatsApp option rather than
// inventing another number.
//
// Environment variables are public build-time configuration (Vite inlines
// them into the bundle). Never put SMTP credentials or private API keys in a
// VITE_* variable.

import { contact } from './content'

export const SERVICE_OPTIONS = [
  'Kitchens',
  'Wardrobes',
  'CNC Services',
  'Furniture',
  'Interior Fit-outs',
  'Doors',
  "Children's Furniture & Toys",
  'Reception Desk',
  'Other',
]

export const BUDGET_OPTIONS = [
  'Under KES 200,000',
  'KES 200,000 – 500,000',
  'KES 500,000 – 1,000,000',
  'Over KES 1,000,000',
  'Not sure yet',
  'Prefer not to say',
]

export const MAP_URL = 'https://maps.google.com/?cid=10284607581527256252'

export const WHATSAPP = {
  number: '254721848498',
  display: '+254 721 848498',
  href: 'https://wa.me/254721848498',
  source: 'https://www.renocon.biz — header/footer wa.me link, checked 2026-12-22',
}

const env = import.meta.env || {}

// Accept a same-origin path such as /api/contact, or an absolute HTTPS URL.
// HTTP is allowed only for local development hosts. Credentials in the URL are
// rejected so no secret can be embedded by accident.
function resolveContactEndpoint(raw) {
  const value = String(raw ?? '').trim()
  if (!value) return ''
  if (value.startsWith('/') && !value.startsWith('//')) return value

  try {
    const url = new URL(value)
    const localHost = url.hostname === 'localhost' || url.hostname === '127.0.0.1'
    const allowedProtocol = url.protocol === 'https:' || (localHost && url.protocol === 'http:')
    if (!allowedProtocol || url.username || url.password) return ''
    return url.toString()
  } catch {
    return ''
  }
}

export const contactEndpoint = resolveContactEndpoint(env.VITE_CONTACT_ENDPOINT)

const rawWhatsAppEnv = String(env.VITE_WHATSAPP_NUMBER ?? '').trim()
const rawWhatsApp = rawWhatsAppEnv || WHATSAPP.number
const whatsappDigits = rawWhatsApp.replace(/\D/g, '')

export const whatsappNumber = /^[1-9]\d{7,14}$/.test(whatsappDigits) ? whatsappDigits : ''
export const whatsappHref = whatsappNumber ? `https://wa.me/${whatsappNumber}` : ''
export const whatsappDisplay = whatsappNumber
  ? whatsappNumber === WHATSAPP.number
    ? WHATSAPP.display
    : `+${whatsappNumber}`
  : ''

export const CONTACT_DETAILS = {
  email: contact.email,
  phones: contact.phones,
  addressLines: contact.addressLines,
  postal: contact.postal,
  mapUrl: MAP_URL,
}
