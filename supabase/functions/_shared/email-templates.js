// Pure email configuration and notification templates shared by the Node
// backend and the Supabase email-worker Edge Function.
//
// No Node, Deno, DOM or SMTP dependencies live in this module so it can be
// imported by both runtimes and unit-tested in Node without a live provider.

import { describeProjectType } from './domain/builder-summary.js'
import { formatEstimateTotal, formatKes } from './domain/pricing-engine.js'

const escapeHtml = (value) =>
  String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')

// Ports blocked on Supabase Edge Functions (outbound SMTP restrictions).
// Port 25 and 587 are blocked; port 465 with implicit TLS is the supported option.
// This is Edge-function specific and must NOT be applied to the legacy Node backend.
const FORBIDDEN_EDGE_SMTP_PORTS = new Set([25, 587])

export function validateEdgeSmtpPort(port) {
  const portNum = Number(port)
  if (FORBIDDEN_EDGE_SMTP_PORTS.has(portNum)) {
    throw new Error(
      `SMTP port ${portNum} is not supported on Supabase Edge Functions. Use port 465 with implicit TLS.`,
    )
  }
  return portNum
}

export function resolveMailConfig(env = {}) {
  const safeEnv = env && typeof env === 'object' ? env : {}
  const smtpUrl = String(safeEnv.SMTP_URL || '').trim()
  const host = String(safeEnv.SMTP_HOST || '').trim()
  const port = Number(safeEnv.SMTP_PORT || 587)
  const secure =
    String(safeEnv.SMTP_SECURE || '').toLowerCase() === 'true' ||
    (Number.isFinite(port) && port === 465)
  const user = String(safeEnv.SMTP_USER || '').trim()
  const pass = safeEnv.SMTP_PASS || ''
  const from = String(safeEnv.MAIL_FROM || '').trim()
  const recipient = String(safeEnv.QUOTATION_RECIPIENT_EMAIL || 'info@renocon.biz').trim()
  const publicUrl = String(safeEnv.APP_PUBLIC_URL || 'http://localhost:5173').replace(/\/+$/, '')

  const missing = []
  if (!from) missing.push('MAIL_FROM')
  if (!recipient) missing.push('QUOTATION_RECIPIENT_EMAIL')
  if (!smtpUrl && !host) missing.push('SMTP_HOST (or SMTP_URL)')

  return {
    smtpUrl,
    host,
    port,
    secure,
    user,
    pass,
    from,
    recipient,
    publicUrl,
    configured: missing.length === 0,
    missing,
  }
}

function estimateLines(estimate) {
  if (!estimate) return []
  const lines = []
  if (estimate.manualAssessmentRequired) {
    lines.push(['Indicative estimate', 'Manual assessment required'])
  } else {
    if (estimate.hasRange) {
      lines.push(['Base project cost', `${formatKes(estimate.baseCost)} – ${formatKes(estimate.baseCostHigh)}`])
      if (estimate.contingency?.applied) {
        lines.push([
          `Contingency allowance (${Math.round(estimate.contingency.rate * 100)}%)`,
          `${formatKes(estimate.contingency.amount)} – ${formatKes(estimate.contingency.amountHigh)}`,
        ])
      }
      lines.push(['Subtotal', `${formatKes(estimate.subtotal)} – ${formatKes(estimate.subtotalHigh)}`])
      if (estimate.vat?.enabled) {
        lines.push([
          `${estimate.vat.label} (${Math.round(estimate.vat.rate * 100)}%)`,
          `${formatKes(estimate.vat.amount)} – ${formatKes(estimate.vat.amountHigh)}`,
        ])
      }
      lines.push(['Indicative total', formatEstimateTotal(estimate)])
    } else {
      lines.push(['Base project cost', formatKes(estimate.baseCost)])
      if (estimate.contingency?.applied) {
        lines.push([
          `Contingency allowance (${Math.round(estimate.contingency.rate * 100)}%)`,
          formatKes(estimate.contingency.amount),
        ])
      }
      lines.push(['Subtotal', formatKes(estimate.subtotal)])
      if (estimate.vat?.enabled) {
        lines.push([
          `${estimate.vat.label} (${Math.round(estimate.vat.rate * 100)}%)`,
          formatKes(estimate.vat.amount),
        ])
      } else {
        lines.push(['VAT', 'Not currently applied — subject to confirmation'])
      }
      lines.push(['Indicative total', formatEstimateTotal(estimate)])
    }
  }
  return lines
}

export function buildInternalEmail(record, config) {
  const { customer, estimate, reference, createdAt } = record
  const servicesLabel = record.services.map((service) => service.label).join(', ')
  const subject = `[Renocon Project Builder] ${reference} — ${customer.fullName} — ${servicesLabel}`
  const adminUrl = `${config.publicUrl}/admin`

  const serviceBlocks = record.services
    .map((service) => {
      const rows = (service.specifications ?? [])
        .map(
          (row) =>
            `<tr><td style="padding:4px 12px 4px 0;color:#6a6256;vertical-align:top">${escapeHtml(row.label)}</td><td style="padding:4px 0;color:#191613">${escapeHtml(row.value)}</td></tr>`,
        )
        .join('')
      const items = (service.lineItems ?? [])
        .map((item) => {
          const amount =
            item.amountHigh && item.amountHigh !== item.amount
              ? `${formatKes(item.amount)} – ${formatKes(item.amountHigh)}`
              : formatKes(item.amount)
          return `<tr><td style="padding:4px 12px 4px 0">${escapeHtml(item.label)}<br /><span style="color:#6a6256;font-size:12px">${escapeHtml(item.detail || '')}</span></td><td style="padding:4px 0;text-align:right;white-space:nowrap">${escapeHtml(amount)}</td></tr>`
        })
        .join('')
      const unquoted = (service.unquotedItems ?? [])
        .map((item) => `<li style="color:#8f1f1a">${escapeHtml(item)}</li>`)
        .join('')
      return `
        <div style="margin:20px 0 8px;padding-top:14px;border-top:1px solid #ded4c2">
          <h3 style="margin:0 0 8px;font-family:Georgia,serif;font-weight:400;font-size:18px">${escapeHtml(service.label)}</h3>
          <table style="border-collapse:collapse;font-size:13px;width:100%">${rows}</table>
          ${items ? `<table style="border-collapse:collapse;font-size:13px;width:100%;margin-top:10px">${items}</table>` : ''}
          ${unquoted ? `<ul style="padding-left:18px;font-size:13px;margin:8px 0 0">${unquoted}</ul>` : ''}
        </div>`
    })
    .join('')

  const totals = estimateLines(estimate)
    .map(
      ([label, value]) =>
        `<tr><td style="padding:3px 12px 3px 0;color:#6a6256">${escapeHtml(label)}</td><td style="padding:3px 0;text-align:right">${escapeHtml(value)}</td></tr>`,
    )
    .join('')

  const attachments = record.attachments.length
    ? `<ul>${record.attachments.map((file) => `<li>${escapeHtml(file.original_name)} (${escapeHtml(file.kind.toUpperCase())}, ${Math.round(file.size_bytes / 1024)} KB) — secure download in the admin dashboard</li>`).join('')}</ul>`
    : '<p style="color:#6a6256">No files uploaded.</p>'

  const manual = (estimate.manualReviewReasons ?? []).length
    ? `<div style="margin-top:14px;padding:12px;background:#f5f0e7;border-left:3px solid #bf241f"><strong>Manual review required</strong><ul style="margin:6px 0 0;padding-left:18px">${estimate.manualReviewReasons.map((reason) => `<li>${escapeHtml(reason)}</li>`).join('')}</ul></div>`
    : ''
  const contingencyNote = estimate.contingency?.applied
    ? `<p style="font-size:13px;color:#6a6256">${escapeHtml(estimate.contingency.explanation)}</p>`
    : ''

  const html = `
  <div style="font-family:Arial,Helvetica,sans-serif;color:#191613;max-width:680px;margin:0 auto;background:#f2ece1;padding:28px">
    <p style="margin:0 0 6px;font-size:11px;letter-spacing:0.16em;text-transform:uppercase;color:#bf241f">Renocon Project Builder</p>
    <h1 style="margin:0 0 4px;font-family:Georgia,'Times New Roman',serif;font-weight:400;font-size:28px">New quotation request</h1>
    <p style="margin:0 0 18px;font-size:14px;color:#6a6256">Reference <strong>${escapeHtml(reference)}</strong> · Submitted ${escapeHtml(new Date(createdAt).toLocaleString('en-KE'))}</p>
    <div style="background:#fff;border:1px solid #ded4c2;padding:18px">
      <h2 style="margin:0 0 8px;font-size:14px;letter-spacing:0.1em;text-transform:uppercase;color:#6a6256">Customer</h2>
      <p style="margin:0;line-height:1.7;font-size:14px">
        ${escapeHtml(customer.fullName)}<br />
        ${escapeHtml(customer.email)}<br />
        ${escapeHtml(customer.phone)}<br />
        ${customer.company ? `${escapeHtml(customer.company)}<br />` : ''}
      </p>
      <h2 style="margin:20px 0 8px;font-size:14px;letter-spacing:0.1em;text-transform:uppercase;color:#6a6256">Project</h2>
      <p style="margin:0;line-height:1.7;font-size:14px">
        Type: ${escapeHtml(describeProjectType(record.projectType))}<br />
        Location: ${escapeHtml(record.details.location)}<br />
        Address / area: ${escapeHtml(record.details.address)}<br />
        Budget: ${escapeHtml(record.details.budget || 'Not provided')}<br />
        Notes: ${escapeHtml(record.details.notes || 'None')}
      </p>
      ${serviceBlocks}
      <div style="margin-top:18px;padding-top:14px;border-top:1px solid #ded4c2">
        <h2 style="margin:0 0 8px;font-size:14px;letter-spacing:0.1em;text-transform:uppercase;color:#6a6256">Indicative estimate</h2>
        <table style="border-collapse:collapse;font-size:13px;width:100%">${totals}</table>
        <p style="font-size:12px;color:#6a6256;margin-top:8px">${escapeHtml(estimate.disclaimer)} Pricing version: ${escapeHtml(record.pricingVersion)} (${escapeHtml(estimate.pricingStatus || 'UNAPPROVED')}).</p>
        ${contingencyNote}
        ${manual}
      </div>
      <div style="margin-top:18px;padding-top:14px;border-top:1px solid #ded4c2">
        <h2 style="margin:0 0 8px;font-size:14px;letter-spacing:0.1em;text-transform:uppercase;color:#6a6256">Uploaded attachments</h2>
        ${attachments}
      </div>
      <p style="margin:20px 0 0"><a href="${escapeHtml(adminUrl)}" style="display:inline-block;background:#bf241f;color:#f2ece1;text-decoration:none;padding:11px 18px;border-radius:4px;font-size:13px">Open quotation dashboard</a></p>
    </div>
  </div>`

  const text = [
    `New quotation request — ${reference}`,
    `Submitted: ${new Date(createdAt).toISOString()}`,
    '',
    `Customer: ${customer.fullName}`,
    `Email: ${customer.email}`,
    `Phone: ${customer.phone}`,
    customer.company ? `Company: ${customer.company}` : '',
    '',
    `Project type: ${describeProjectType(record.projectType)}`,
    `Location: ${record.details.location}`,
    `Address / area: ${record.details.address}`,
    `Budget: ${record.details.budget || 'Not provided'}`,
    `Notes: ${record.details.notes || 'None'}`,
    '',
    'Services:',
    ...record.services.flatMap((service) => {
      const specs = (service.specifications ?? []).map((row) => `  - ${row.label}: ${row.value}`)
      const items = (service.lineItems ?? []).map(
        (item) =>
          `  * ${item.label}: ${formatKes(item.amount)}${item.amountHigh !== item.amount ? ` – ${formatKes(item.amountHigh)}` : ''}`,
      )
      return [`${service.label}`, ...specs, ...items]
    }),
    '',
    'Indicative estimate:',
    ...estimateLines(estimate).map(([label, value]) => `  ${label}: ${value}`),
    `Pricing version: ${record.pricingVersion} (${estimate.pricingStatus || 'UNAPPROVED'})`,
    estimate.manualReviewReasons?.length
      ? `Manual review required:\n${estimate.manualReviewReasons.map((reason) => `  - ${reason}`).join('\n')}`
      : '',
    '',
    record.attachments.length
      ? `Attachments:\n${record.attachments.map((file) => `  - ${file.original_name} (${file.kind}, ${Math.round(file.size_bytes / 1024)} KB) — secure download in admin dashboard`).join('\n')}`
      : 'Attachments: none',
    '',
    `Admin dashboard: ${adminUrl}`,
  ]
    .filter((line) => line !== '')
    .join('\n')

  return { subject, html, text }
}

export function buildCustomerEmail(record, config) {
  const { customer, estimate, reference } = record
  const servicesLabel = record.services.map((service) => service.label).join(', ')
  const subject = `Your Renocon quotation request ${reference} has been received`
  const totals = estimateLines(estimate)
    .map(
      ([label, value]) =>
        `<tr><td style="padding:3px 12px 3px 0;color:#6a6256">${escapeHtml(label)}</td><td style="padding:3px 0;text-align:right">${escapeHtml(value)}</td></tr>`,
    )
    .join('')

  const serviceRows = record.services
    .map((service) => {
      const rows = (service.specifications ?? [])
        .map(
          (row) =>
            `<tr><td style="padding:3px 12px 3px 0;color:#6a6256;vertical-align:top;font-size:13px">${escapeHtml(row.label)}</td><td style="padding:3px 0;font-size:13px">${escapeHtml(row.value)}</td></tr>`,
        )
        .join('')
      return `<h3 style="margin:16px 0 6px;font-family:Georgia,serif;font-weight:400;font-size:17px">${escapeHtml(service.label)}</h3><table style="border-collapse:collapse;width:100%">${rows}</table>`
    })
    .join('')

  const html = `
  <div style="font-family:Arial,Helvetica,sans-serif;color:#191613;max-width:640px;margin:0 auto;background:#f2ece1;padding:28px">
    <p style="margin:0 0 6px;font-size:11px;letter-spacing:0.16em;text-transform:uppercase;color:#bf241f">Renocon Ltd</p>
    <h1 style="margin:0 0 10px;font-family:Georgia,'Times New Roman',serif;font-weight:400;font-size:28px;line-height:1.15">Your quotation request has been received.</h1>
    <p style="font-size:14px;line-height:1.7">Dear ${escapeHtml(customer.fullName)},</p>
    <p style="font-size:14px;line-height:1.7">Thank you for using the Renocon Project Builder. Your formal quotation request has been received and recorded under reference <strong>${escapeHtml(reference)}</strong>.</p>
    <div style="background:#fff;border:1px solid #ded4c2;padding:18px">
      <p style="margin:0 0 4px;font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:#6a6256">Reference</p>
      <p style="margin:0 0 14px;font-size:22px;font-family:Georgia,serif;letter-spacing:0.04em">${escapeHtml(reference)}</p>
      <p style="margin:0;font-size:13px;line-height:1.7;color:#3b352e">
        Project type: ${escapeHtml(describeProjectType(record.projectType))}<br />
        Services: ${escapeHtml(servicesLabel)}<br />
        Location: ${escapeHtml(record.details.location)}<br />
        Submitted: ${escapeHtml(new Date(record.createdAt).toLocaleString('en-KE'))}
      </p>
      ${serviceRows}
      <div style="margin-top:18px;padding-top:14px;border-top:1px solid #ded4c2">
        <p style="margin:0 0 8px;font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:#6a6256">Your indicative estimate</p>
        <table style="border-collapse:collapse;width:100%;font-size:13px">${totals}</table>
        <p style="margin:10px 0 0;font-size:12px;color:#6a6256;line-height:1.6">${escapeHtml(estimate.disclaimer)}${estimate.contingency?.applied ? ` ${escapeHtml(estimate.contingency.explanation)}` : ''} Pricing version: ${escapeHtml(record.pricingVersion)} (${escapeHtml(estimate.pricingStatus || 'UNAPPROVED')}).</p>
      </div>
    </div>
    <p style="margin:18px 0 0;font-size:14px;font-weight:bold">What happens next</p>
    <ol style="font-size:14px;line-height:1.7;padding-left:20px;margin:6px 0 0">
      <li>Our team reviews your specifications and uploaded files.</li>
      <li>If anything needs confirming, we will contact you using the details you provided.</li>
      <li>We prepare and send your formal quotation. The indicative estimate shown above is not a confirmed quotation.</li>
    </ol>
    <p style="margin:20px 0 0;font-size:13px;line-height:1.7;color:#3b352e">Renocon Ltd · 5 Bandari Road, Nairobi South, Nairobi, Kenya<br />info@renocon.biz · +254 20 2667770</p>
    <p style="margin:18px 0 0"><a href="${escapeHtml(config.publicUrl + '/')}" style="color:#bf241f;font-size:13px">Return to the Renocon website</a></p>
  </div>`

  const text = [
    'Your Renocon quotation request has been received.',
    '',
    `Dear ${customer.fullName},`,
    '',
    `Thank you for using the Renocon Project Builder. Your formal quotation request has been received and recorded under reference ${reference}.`,
    '',
    `Project type: ${describeProjectType(record.projectType)}`,
    `Services: ${servicesLabel}`,
    `Location: ${record.details.location}`,
    `Submitted: ${new Date(record.createdAt).toLocaleString('en-KE')}`,
    '',
    'Indicative estimate:',
    ...estimateLines(estimate).map(([label, value]) => `  ${label}: ${value}`),
    '',
    estimate.disclaimer,
    estimate.contingency?.applied ? estimate.contingency.explanation : '',
    '',
    'What happens next:',
    '1. Our team reviews your specifications and uploaded files.',
    '2. If anything needs confirming, we will contact you.',
    '3. We prepare and send your formal quotation. The indicative estimate is not a confirmed quotation.',
    '',
    'Renocon Ltd · 5 Bandari Road, Nairobi South, Nairobi, Kenya',
    'info@renocon.biz · +254 20 2667770',
    config.publicUrl + '/',
  ]
    .filter((line) => line !== '')
    .join('\n')

  return { subject, html, text }
}

export function buildQuotationNotificationMessage(record, kind, config, options = {}) {
  const isInternal = kind === 'internal'
  if (!isInternal && kind !== 'customer_ack') return null
  const built = isInternal ? buildInternalEmail(record, config) : buildCustomerEmail(record, config)
  return {
    kind,
    recipient: isInternal ? config.recipient : record.customer.email,
    replyTo: isInternal ? record.customer.email : undefined,
    subject: options.subject || built.subject,
    html: built.html,
    text: built.text,
  }
}

// Removes newlines/control characters and redacts email addresses and
// JWT-like tokens before a delivery error is stored or logged.
export function sanitizeEmailError(error) {
  const raw = error && error.message ? String(error.message) : String(error ?? '')
  return raw
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\b([a-z][a-z0-9+.-]*:\/\/)[^\s/@]+@/gi, '$1[REDACTED_CREDENTIALS]@')
    .replace(/eyJ[A-Za-z0-9-_]+\.[A-Za-z0-9-_]+\.[A-Za-z0-9-_]+/g, '[REDACTED_TOKEN]')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[REDACTED_EMAIL]')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .slice(0, 500) || 'Notification delivery failed.'
}
