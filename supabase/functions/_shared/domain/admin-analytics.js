// Server-side analytics aggregation for the Renocon admin dashboard.
//
// Pure and deterministic so the same rules can be unit tested and reused by
// the `admin` Edge Function without touching the database schema.
//
// Definitions (kept explicit so every figure can be traced back to records):
//   - Total enquiries          every quotation request row.
//   - New enquiries            status === 'New'.
//   - Awaiting review          status === 'New' or 'Under Review' (not yet quoted).
//   - Accepted quotations      status === 'Accepted'.
//   - Pipeline value           sum of total_low .. total_high for open statuses:
//                              New, Under Review, Awaiting More Information,
//                              Quotation Prepared, Sent to Customer.
//   - openUnpriced             open enquiries without an automatic estimate value.
//   - Win rate                 accepted / (accepted + declined), null when no decisions.
//   - Comparison                rolling 30-day window vs the preceding 30 days.
//                              deltaTotalPct is null when the prior window is empty.
//   - Trend buckets            Nairobi (EAT, UTC+3) calendar months, oldest first,
//                              including zero months so the axis stays continuous.
//   - Service demand           unique (request_id, service_key) rows per existing
//                              service definition.
//
// All figures are computed from the complete request set supplied by the
// caller, never from a paginated page slice.

import { QUOTATION_STATUSES, SERVICE_DEFINITIONS } from './builder-schema.js'
import { describeProjectType } from './builder-summary.js'

export const ANALYTICS_RANGES = {
  '6m': { key: '6m', months: 6, label: 'Last 6 months' },
  '12m': { key: '12m', months: 12, label: 'Last 12 months' },
  '24m': { key: '24m', months: 24, label: 'Last 24 months' },
}

export const OPEN_STATUSES = [
  'New',
  'Under Review',
  'Awaiting More Information',
  'Quotation Prepared',
  'Sent to Customer',
]

export const AWAITING_REVIEW_STATUSES = ['New', 'Under Review']

const MONTH_LABELS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
]

const DAY_MS = 24 * 60 * 60 * 1000
// Kenya has no daylight saving; EAT is always UTC+3.
const NAIROBI_OFFSET_MS = 3 * 60 * 60 * 1000

function toNumber(value) {
  const number = Number(value)
  return Number.isFinite(number) ? number : 0
}

function timestamp(value) {
  if (value == null) return null
  const ms = new Date(value).getTime()
  return Number.isFinite(ms) ? ms : null
}

function round1(value) {
  return Math.round(value * 10) / 10
}

function roundShare(count, total) {
  if (!total) return 0
  return Math.round((count / total) * 10000) / 10000
}

function nairobiParts(ms) {
  const date = new Date(ms + NAIROBI_OFFSET_MS)
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth(),
    day: date.getUTCDate(),
  }
}

function monthKey(ms) {
  const { year, month } = nairobiParts(ms)
  return `${year}-${String(month + 1).padStart(2, '0')}`
}

function buildMonthBuckets(months, nowMs) {
  const { year, month } = nairobiParts(nowMs)
  const buckets = []
  for (let offset = months - 1; offset >= 0; offset -= 1) {
    const date = new Date(Date.UTC(year, month - offset, 1))
    const bucketYear = date.getUTCFullYear()
    const bucketMonth = date.getUTCMonth()
    buckets.push({
      key: `${bucketYear}-${String(bucketMonth + 1).padStart(2, '0')}`,
      year: bucketYear,
      month: bucketMonth + 1,
      label: MONTH_LABELS[bucketMonth],
      count: 0,
      valueLow: 0,
      valueHigh: 0,
      accepted: 0,
    })
  }
  return buckets
}

function normaliseRequest(row) {
  const low = toNumber(row.total_low ?? row.totalLow)
  const highRaw = row.total_high ?? row.totalHigh
  const high = Math.max(low, highRaw == null ? low : toNumber(highRaw))
  const createdValue = row.created_at ?? row.createdAt
  return {
    id: row.id,
    reference: String(row.reference ?? ''),
    customerId: row.customer_id ?? row.customerId ?? null,
    projectType: row.project_type ?? row.projectType ?? null,
    status: String(row.status ?? ''),
    createdMs: timestamp(createdValue),
    createdIso: createdValue ?? null,
    low,
    high,
  }
}

function summarise(rows) {
  const summary = {
    total: rows.length,
    newCount: 0,
    awaitingReview: 0,
    open: 0,
    openUnpriced: 0,
    accepted: 0,
    declined: 0,
    closed: 0,
    decided: 0,
    winRate: null,
    pipelineLow: 0,
    pipelineHigh: 0,
    acceptedValueLow: 0,
    acceptedValueHigh: 0,
  }

  for (const row of rows) {
    const status = row.status
    if (status === 'New') summary.newCount += 1
    if (AWAITING_REVIEW_STATUSES.includes(status)) summary.awaitingReview += 1
    if (OPEN_STATUSES.includes(status)) {
      summary.open += 1
      summary.pipelineLow += row.low
      summary.pipelineHigh += row.high
      if (row.low <= 0 && row.high <= 0) summary.openUnpriced += 1
    }
    if (status === 'Accepted') {
      summary.accepted += 1
      summary.acceptedValueLow += row.low
      summary.acceptedValueHigh += row.high
    }
    if (status === 'Declined') summary.declined += 1
    if (status === 'Closed') summary.closed += 1
  }

  summary.pipelineLow = Math.round(summary.pipelineLow)
  summary.pipelineHigh = Math.round(summary.pipelineHigh)
  summary.acceptedValueLow = Math.round(summary.acceptedValueLow)
  summary.acceptedValueHigh = Math.round(summary.acceptedValueHigh)
  summary.decided = summary.accepted + summary.declined
  summary.winRate = summary.decided > 0 ? roundShare(summary.accepted, summary.decided) : null
  return summary
}

function compareRecent(a, b) {
  const aMs = a.createdMs ?? -Infinity
  const bMs = b.createdMs ?? -Infinity
  if (aMs !== bMs) return bMs - aMs
  return b.reference.localeCompare(a.reference)
}

/**
 * Build the complete admin overview payload from raw request rows.
 *
 * @param {object} input
 * @param {Array}  input.requests     complete quotation_requests rows (minimal columns)
 * @param {Array}  input.services     quotation_services rows: { request_id, service_key }
 * @param {object} [input.customers]  map of customer_id -> { full_name }
 * @param {object} [input.recentMeta] map of request_id -> { manualAssessmentRequired }
 * @param {string} [input.range]      '6m' | '12m' | '24m'
 * @param {number|string|Date} [input.now]
 * @param {number} [input.recentLimit]
 */
export function aggregateAnalytics({
  requests = [],
  services = [],
  customers = {},
  recentMeta = {},
  range = '12m',
  now = Date.now(),
  recentLimit = 6,
} = {}) {
  const nowMs = (() => {
    if (typeof now === 'number' && Number.isFinite(now)) return now
    const parsed = new Date(now).getTime()
    return Number.isFinite(parsed) ? parsed : Date.now()
  })()

  const requestedKey = String(range || '')
  const rangeDef = ANALYTICS_RANGES[requestedKey] ?? ANALYTICS_RANGES['12m']

  const rows = (Array.isArray(requests) ? requests : [])
    .filter((row) => row && row.id != null)
    .map(normaliseRequest)

  const allTime = summarise(rows)

  // Rolling 30-day comparison windows.
  const last30From = nowMs - 30 * DAY_MS
  const prior30From = nowMs - 60 * DAY_MS
  const last30Rows = rows.filter(
    (row) => row.createdMs != null && row.createdMs > last30From,
  )
  const prior30Rows = rows.filter(
    (row) =>
      row.createdMs != null &&
      row.createdMs > prior30From &&
      row.createdMs <= last30From,
  )
  const last30 = summarise(last30Rows)
  const prior30 = summarise(prior30Rows)
  const deltaTotalPct =
    prior30.total > 0
      ? round1(((last30.total - prior30.total) / prior30.total) * 100)
      : null

  // Status distribution across every workflow status, plus any unexpected ones
  // so the breakdown always sums to the total number of records.
  const statusCounts = new Map()
  for (const row of rows) {
    statusCounts.set(row.status, (statusCounts.get(row.status) ?? 0) + 1)
  }
  const orderedStatuses = [
    ...QUOTATION_STATUSES,
    ...[...statusCounts.keys()]
      .filter((status) => !QUOTATION_STATUSES.includes(status))
      .sort(),
  ]
  const statusBreakdown = orderedStatuses.map((status) => {
    const count = statusCounts.get(status) ?? 0
    return { status, count, share: roundShare(count, allTime.total) }
  })

  // Monthly trend for the requested range.
  const buckets = buildMonthBuckets(rangeDef.months, nowMs)
  const bucketByKey = new Map(buckets.map((bucket) => [bucket.key, bucket]))
  for (const row of rows) {
    if (row.createdMs == null) continue
    const bucket = bucketByKey.get(monthKey(row.createdMs))
    if (!bucket) continue
    bucket.count += 1
    bucket.valueLow += row.low
    bucket.valueHigh += row.high
    if (row.status === 'Accepted') bucket.accepted += 1
  }
  for (const bucket of buckets) {
    bucket.valueLow = Math.round(bucket.valueLow)
    bucket.valueHigh = Math.round(bucket.valueHigh)
  }

  // Service demand from actual service selections (unique per request).
  const servicesByKey = new Map(SERVICE_DEFINITIONS.map((service) => [service.key, 0]))
  const seenServiceSelections = new Set()
  for (const row of Array.isArray(services) ? services : []) {
    if (!row) continue
    const key = row.service_key ?? row.serviceKey
    const requestId = row.request_id ?? row.requestId
    if (!key || !servicesByKey.has(key) || !requestId) continue
    const selectionKey = `${requestId}::${key}`
    if (seenServiceSelections.has(selectionKey)) continue
    seenServiceSelections.add(selectionKey)
    servicesByKey.set(key, (servicesByKey.get(key) ?? 0) + 1)
  }
  const serviceOrder = new Map(
    SERVICE_DEFINITIONS.map((service, index) => [service.key, index]),
  )
  const serviceDemand = SERVICE_DEFINITIONS.map((service) => {
    const count = servicesByKey.get(service.key) ?? 0
    return {
      key: service.key,
      label: service.label,
      count,
      share: roundShare(count, allTime.total),
    }
  }).sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count
    return (serviceOrder.get(a.key) ?? 0) - (serviceOrder.get(b.key) ?? 0)
  })

  // Recent enquiries: only the fields needed for the compact dashboard list.
  // Deliberately excludes email, phone, company and address (not needed here).
  const customerMap = customers && typeof customers.get === 'function'
    ? customers
    : new Map(Object.entries(customers || {}))
  const recent = [...rows]
    .sort(compareRecent)
    .slice(0, Math.max(0, recentLimit))
    .map((row) => {
      const customer = row.customerId ? customerMap.get(row.customerId) : null
      const meta = recentMeta?.[row.id] ?? {}
      return {
        id: row.id,
        reference: row.reference,
        customerName: customer?.full_name ?? customer?.fullName ?? 'Unknown customer',
        projectType: row.projectType,
        projectTypeLabel: describeProjectType(row.projectType),
        createdAt: row.createdIso,
        status: row.status,
        total: row.low,
        totalHigh: row.high,
        hasRange: row.high !== row.low,
        manualAssessmentRequired: Boolean(meta.manualAssessmentRequired),
      }
    })

  return {
    generatedAt: new Date(nowMs).toISOString(),
    range: { ...rangeDef },
    totals: {
      allTime,
      last30,
      prior30,
      deltaTotalPct,
    },
    statusBreakdown,
    trend: {
      rangeKey: rangeDef.key,
      months: rangeDef.months,
      buckets,
    },
    services: serviceDemand,
    recent,
  }
}
