// Genuine backend email notifications via nodemailer.
//
// When SMTP is not configured, notifications are recorded as
// `not_configured` — nothing fakes delivery. Configure SMTP_HOST / SMTP_PORT /
// SMTP_USER / SMTP_PASS / MAIL_FROM / QUOTATION_RECIPIENT_EMAIL to enable.

import nodemailer from 'nodemailer'
import { nowIso } from './db.mjs'
import { describeService } from '../shared/builder-summary.js'
import { SERVICE_LABELS } from '../shared/builder-schema.js'
import {
  buildCustomerEmail,
  buildInternalEmail,
  resolveMailConfig,
} from '../supabase/functions/_shared/email-templates.js'

const escapeHtml = (value) =>
  String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')

const nl2br = (value) => escapeHtml(value).replace(/\n/g, '<br />')

export { resolveMailConfig }

function createTransport(config) {
  if (!config.configured) return null
  if (config.smtpUrl) return nodemailer.createTransport(config.smtpUrl)
  const options = {
    host: config.host,
    port: config.port,
    secure: config.secure,
  }
  if (config.user) {
    options.auth = { user: config.user, pass: config.pass }
  }
  return nodemailer.createTransport(options)
}

export async function sendQuotationNotifications(db, record, { env = process.env, logger = console } = {}) {
  const config = resolveMailConfig(env)
  const messages = [
    { kind: 'internal', recipient: config.recipient, ...buildInternalEmail(record, config), replyTo: record.customer.email },
    { kind: 'customer_ack', recipient: record.customer.email, ...buildCustomerEmail(record, config) },
  ]

  let transport = null
  let transportError = null
  if (config.configured) {
    try {
      transport = createTransport(config)
    } catch (error) {
      transportError = error?.message || String(error)
    }
  }

  const results = []
  for (const message of messages) {
    const createdAt = nowIso()
    if (!config.configured || !transport) {
      const reason =
        transportError ||
        `Email delivery is not configured. Missing: ${config.missing.join(', ')}.`
      const result = db
        .prepare(
          `INSERT INTO email_notifications (request_id, kind, recipient, subject, status, error, created_at)
           VALUES (?, ?, ?, ?, 'not_configured', ?, ?)`,
        )
        .run(record.id, message.kind, message.recipient, message.subject, reason, createdAt)
      results.push({ id: Number(result.lastInsertRowid), kind: message.kind, status: 'not_configured', error: reason })
      continue
    }

    const inserted = db
      .prepare(
        `INSERT INTO email_notifications (request_id, kind, recipient, subject, status, created_at)
         VALUES (?, ?, ?, ?, 'pending', ?)`,
      )
      .run(record.id, message.kind, message.recipient, message.subject, createdAt)
    const notificationId = Number(inserted.lastInsertRowid)

    try {
      const info = await transport.sendMail({
        from: config.from,
        to: message.recipient,
        replyTo: message.replyTo,
        subject: message.subject,
        text: message.text,
        html: message.html,
      })
      db.prepare(
        `UPDATE email_notifications SET status = 'sent', message_id = ?, sent_at = ?, error = NULL WHERE id = ?`,
      ).run(String(info?.messageId || ''), nowIso(), notificationId)
      results.push({ id: notificationId, kind: message.kind, status: 'sent' })
    } catch (error) {
      const reason = error?.message || String(error)
      logger.warn?.(`[email] Failed to send ${message.kind} notification: ${reason}`)
      db.prepare(`UPDATE email_notifications SET status = 'failed', error = ? WHERE id = ?`).run(
        reason,
        notificationId,
      )
      results.push({ id: notificationId, kind: message.kind, status: 'failed', error: reason })
    }
  }

  return { configured: config.configured, results }
}

export const __emailHelpers = { buildInternalEmail, buildCustomerEmail, describeService, SERVICE_LABELS, nl2br }
