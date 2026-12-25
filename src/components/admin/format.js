import { formatKes } from '../../../shared/pricing-engine.js'

// Status palette — muted, distinguishable tones that sit comfortably on the
// dark dashboard surfaces without turning the charts into a rainbow.
export const STATUS_TONES = {
  New: 'new',
  'Under Review': 'review',
  'Awaiting More Information': 'awaiting',
  'Quotation Prepared': 'prepared',
  'Sent to Customer': 'sent',
  Accepted: 'accepted',
  Declined: 'declined',
  Closed: 'closed',
}

export const STATUS_COLORS = {
  New: 'var(--adm-accent)',
  'Under Review': '#e6b15f',
  'Awaiting More Information': '#b7a06c',
  'Quotation Prepared': '#8ea7c7',
  'Sent to Customer': '#7fb3b0',
  Accepted: '#86c39a',
  Declined: '#d9736b',
  Closed: '#6f6961',
}

export function statusTone(status) {
  return STATUS_TONES[status] || 'closed'
}

function toDate(value) {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

export function formatDateTime(value) {
  const date = toDate(value)
  if (!date) return '—'
  return date.toLocaleString('en-KE', { dateStyle: 'medium', timeStyle: 'short' })
}

export function formatDate(value) {
  const date = toDate(value)
  if (!date) return '—'
  return date.toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' })
}

export function formatTime(value) {
  const date = toDate(value)
  if (!date) return '—'
  return date.toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' })
}

export function formatDateShort(value) {
  const date = toDate(value)
  if (!date) return '—'
  return date.toLocaleDateString('en-KE', { day: 'numeric', month: 'short' })
}

export function formatBytes(bytes) {
  const value = Number(bytes) || 0
  if (value < 1024) return `${value} B`
  if (value < 1024 * 1024) return `${Math.round(value / 1024)} KB`
  return `${(value / (1024 * 1024)).toFixed(1)} MB`
}

export function formatKesRange(low, high) {
  const safeLow = Math.round(Number(low) || 0)
  const safeHigh = Math.round(Number(high) || safeLow)
  return safeHigh !== safeLow
    ? `${formatKes(safeLow)} – ${formatKes(safeHigh)}`
    : formatKes(safeLow)
}

function compactAmount(amount) {
  const value = Number(amount) || 0
  const abs = Math.abs(value)
  const trim = (number) => {
    const fixed = number >= 100 ? number.toFixed(0) : number >= 10 ? number.toFixed(1) : number.toFixed(2)
    return fixed.replace(/\.0+$|(\.\d*[1-9])0+$/, '$1')
  }
  if (abs >= 1e9) return `${trim(value / 1e9)}B`
  if (abs >= 1e6) return `${trim(value / 1e6)}M`
  if (abs >= 1e4) return `${trim(value / 1e3)}K`
  return Math.round(value).toLocaleString('en-KE')
}

// Compact currency for headline metrics, e.g. KES 1.32M.
export function formatKesCompact(amount) {
  return `KES ${compactAmount(amount)}`
}

export function formatKesRangeCompact(low, high) {
  const safeLow = Number(low) || 0
  const safeHigh = Number(high) || safeLow
  if (Math.round(safeHigh) === Math.round(safeLow)) return formatKesCompact(safeLow)
  return `KES ${compactAmount(safeLow)} – ${compactAmount(safeHigh)}`
}

export function formatPercent(fraction, digits = 0) {
  const value = Number(fraction)
  if (!Number.isFinite(value) || value <= 0) return '0%'
  const percent = value * 100
  if (percent > 0 && percent < 0.5 && digits === 0) return '<1%'
  return `${percent.toFixed(digits).replace(/\.0+$/, '')}%`
}

export function initials(name, fallback = 'R') {
  const words = String(name || '').trim().split(/\s+/).filter(Boolean)
  if (!words.length) return fallback
  return words.slice(0, 2).map((word) => word[0]?.toUpperCase() || '').join('') || fallback
}

export function pluralize(count, singular, plural = `${singular}s`) {
  return `${count} ${count === 1 ? singular : plural}`
}

// Compact value text for list rows and dashboard cards. Manual-assessment
// enquiries have no automatic total, so they are labelled rather than shown
// as a misleading zero.
export function quoteValueCompact(item, manualLabel = 'Manual assessment') {
  if (!item) return '—'
  if (item.manualAssessmentRequired) return manualLabel
  return formatKesRangeCompact(item.total ?? item.totalLow ?? 0, item.totalHigh ?? item.total ?? 0)
}

export function quoteValueText(item) {
  if (!item) return '—'
  if (item.manualAssessmentRequired) return 'Manual assessment'
  return formatKesRange(item.total ?? item.totalLow, item.totalHigh ?? item.total)
}
