import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  aggregateAnalytics,
  ANALYTICS_RANGES,
  OPEN_STATUSES,
} from '../supabase/functions/_shared/domain/admin-analytics.js'
import { QUOTATION_STATUSES } from '../shared/builder-schema.js'

const NOW = Date.parse('2026-12-25T14:00:00.000Z')

function request(overrides) {
  return {
    id: overrides.id,
    reference: overrides.reference,
    customer_id: overrides.customer_id ?? 'c1',
    project_type: overrides.project_type ?? 'residential',
    status: overrides.status ?? 'New',
    total_low: overrides.total_low ?? 0,
    total_high: overrides.total_high ?? overrides.total_low ?? 0,
    created_at: overrides.created_at ?? '2026-12-24T10:00:00.000Z',
  }
}

// Mirrors the shape and distribution of the live dataset: 7 requests, all New,
// one requiring manual assessment (zero automatic total), single month.
function liveShapeDataset() {
  const totals = [704000, 275000, 99000, 118800, 0, 60500, 65000]
  const requests = totals.map((total, index) =>
    request({
      id: `req-${index + 1}`,
      reference: `REN-2026-${String(index + 1).padStart(5, '0')}`,
      total_low: total,
      total_high: total,
      created_at: `2026-12-${index === 6 ? '25' : '24'}T${String(8 + index).padStart(2, '0')}:10:00.000Z`,
    }),
  )
  const services = [
    { request_id: 'req-1', service_key: 'furniture' },
    { request_id: 'req-2', service_key: 'furniture' },
    { request_id: 'req-3', service_key: 'furniture' },
    { request_id: 'req-4', service_key: 'furniture' },
    { request_id: 'req-5', service_key: 'wardrobes' },
    { request_id: 'req-6', service_key: 'wardrobes' },
    { request_id: 'req-7', service_key: 'kitchens' },
  ]
  return {
    requests,
    services,
    customers: {
      c1: { full_name: 'Customer One' },
    },
    recentMeta: { 'req-5': { manualAssessmentRequired: true } },
  }
}

test('empty dataset returns a complete, consistent zero-state payload', () => {
  const result = aggregateAnalytics({ now: NOW, range: '12m' })

  assert.equal(result.totals.allTime.total, 0)
  assert.equal(result.totals.allTime.newCount, 0)
  assert.equal(result.totals.allTime.awaitingReview, 0)
  assert.equal(result.totals.allTime.accepted, 0)
  assert.equal(result.totals.allTime.pipelineLow, 0)
  assert.equal(result.totals.allTime.pipelineHigh, 0)
  assert.equal(result.totals.allTime.winRate, null)
  assert.equal(result.totals.deltaTotalPct, null)

  assert.equal(result.statusBreakdown.length, QUOTATION_STATUSES.length)
  assert.ok(result.statusBreakdown.every((row) => row.count === 0 && row.share === 0))

  assert.equal(result.trend.rangeKey, '12m')
  assert.equal(result.trend.buckets.length, 12)
  assert.ok(result.trend.buckets.every((bucket) => bucket.count === 0 && bucket.valueLow === 0))
  assert.equal(result.trend.buckets.at(-1).key, '2026-12')

  assert.equal(result.services.length, 5)
  assert.ok(result.services.every((service) => service.count === 0 && service.share === 0))
  assert.deepEqual(result.recent, [])
})

test('live-shape dataset matches SQL ground truth and stays consistent', () => {
  const dataset = liveShapeDataset()
  const result = aggregateAnalytics({ ...dataset, now: NOW, range: '12m' })

  // Totals.
  assert.equal(result.totals.allTime.total, 7)
  assert.equal(result.totals.allTime.newCount, 7)
  assert.equal(result.totals.allTime.awaitingReview, 7)
  assert.equal(result.totals.allTime.accepted, 0)
  assert.equal(result.totals.allTime.decided, 0)
  assert.equal(result.totals.allTime.winRate, null)
  assert.equal(result.totals.allTime.open, 7)
  assert.equal(result.totals.allTime.openUnpriced, 1)
  assert.equal(result.totals.allTime.pipelineLow, 1322300)
  assert.equal(result.totals.allTime.pipelineHigh, 1322300)

  // Status breakdown sums to the total and preserves every workflow status.
  const statusSum = result.statusBreakdown.reduce((sum, row) => sum + row.count, 0)
  assert.equal(statusSum, 7)
  assert.equal(result.statusBreakdown.length, 8)
  assert.deepEqual(
    result.statusBreakdown.map((row) => row.status),
    QUOTATION_STATUSES,
  )
  assert.equal(result.statusBreakdown.find((row) => row.status === 'New').count, 7)
  assert.equal(result.statusBreakdown.find((row) => row.status === 'New').share, 1)

  // Trend: single populated month, zero months kept for continuity.
  assert.equal(result.trend.buckets.length, 12)
  assert.equal(result.trend.buckets.at(-1).key, '2026-12')
  assert.equal(result.trend.buckets.at(-1).count, 7)
  assert.equal(result.trend.buckets.at(-1).valueLow, 1322300)
  assert.equal(
    result.trend.buckets.reduce((sum, bucket) => sum + bucket.count, 0),
    7,
  )

  // Service demand matches the submitted service rows.
  assert.deepEqual(
    result.services.slice(0, 3).map((service) => [service.key, service.count]),
    [
      ['furniture', 4],
      ['wardrobes', 2],
      ['kitchens', 1],
    ],
  )
  assert.equal(result.services.find((service) => service.key === 'cnc').count, 0)
  assert.equal(result.services.find((service) => service.key === 'furniture').share, 0.5714)

  // Recent enquiries: newest first, capped at six, no contact PII.
  assert.equal(result.recent.length, 6)
  assert.equal(result.recent[0].reference, 'REN-2026-00007')
  assert.equal(result.recent[0].customerName, 'Customer One')
  assert.equal(result.recent[0].projectTypeLabel, 'Residential')
  assert.equal(result.recent[0].manualAssessmentRequired, false)
  assert.equal(
    result.recent.find((item) => item.reference === 'REN-2026-00005').manualAssessmentRequired,
    true,
  )
  for (const item of result.recent) {
    assert.deepEqual(
      Object.keys(item).sort(),
      [
        'createdAt',
        'customerName',
        'hasRange',
        'id',
        'manualAssessmentRequired',
        'projectType',
        'projectTypeLabel',
        'reference',
        'status',
        'total',
        'totalHigh',
      ],
    )
  }
  // The oldest request is outside the six most recent.
  assert.ok(!result.recent.some((item) => item.reference === 'REN-2026-00001'))

  // Comparison: nothing existed in the prior 30-day window, so no percentage.
  assert.equal(result.totals.last30.total, 7)
  assert.equal(result.totals.prior30.total, 0)
  assert.equal(result.totals.deltaTotalPct, null)
})

test('metrics follow workflow status definitions across a richer dataset', () => {
  const now = Date.parse('2026-06-15T12:00:00.000Z')
  const requests = [
    request({ id: 'a', reference: 'REN-2026-00001', status: 'New', total_low: 100000, total_high: 120000, created_at: '2026-06-10T09:00:00.000Z' }),
    request({ id: 'b', reference: 'REN-2026-00002', status: 'Under Review', total_low: 0, total_high: 0, created_at: '2026-06-02T09:00:00.000Z' }),
    request({ id: 'c', reference: 'REN-2026-00003', status: 'Awaiting More Information', total_low: 50000, total_high: 50000, created_at: '2026-05-20T09:00:00.000Z' }),
    request({ id: 'd', reference: 'REN-2026-00004', status: 'Quotation Prepared', total_low: 200000, total_high: 250000, created_at: '2026-05-10T09:00:00.000Z' }),
    request({ id: 'e', reference: 'REN-2026-00005', status: 'Sent to Customer', total_low: 80000, total_high: 80000, created_at: '2026-04-10T09:00:00.000Z' }),
    request({ id: 'f', reference: 'REN-2026-00006', status: 'Accepted', total_low: 300000, total_high: 320000, created_at: '2026-04-01T09:00:00.000Z' }),
    request({ id: 'g', reference: 'REN-2026-00007', status: 'Declined', total_low: 70000, total_high: 70000, created_at: '2026-03-15T09:00:00.000Z' }),
    request({ id: 'h', reference: 'REN-2026-00008', status: 'Closed', total_low: 40000, total_high: 40000, created_at: '2026-02-01T09:00:00.000Z' }),
    // Prior 30-day window (before 2026-05-16T12:00Z): two requests.
    request({ id: 'i', reference: 'REN-2026-00009', status: 'New', total_low: 10000, created_at: '2026-05-01T09:00:00.000Z' }),
    request({ id: 'j', reference: 'REN-2026-00010', status: 'Accepted', total_low: 90000, created_at: '2026-05-02T09:00:00.000Z' }),
  ]

  const result = aggregateAnalytics({ requests, now, range: '24m' })
  const all = result.totals.allTime

  assert.equal(all.total, 10)
  assert.equal(all.newCount, 2) // a + i
  assert.equal(all.awaitingReview, 3) // New + Under Review: a, i, b
  assert.equal(all.accepted, 2) // f + j
  assert.equal(all.declined, 1)
  assert.equal(all.closed, 1)
  assert.equal(all.decided, 3)
  assert.equal(all.winRate, 0.6667)
  assert.equal(all.acceptedValueLow, 390000)
  assert.equal(all.acceptedValueHigh, 410000)

  // Pipeline = New + Under Review + Awaiting + Prepared + Sent.
  assert.equal(all.open, 6)
  assert.equal(all.openUnpriced, 1) // b
  assert.equal(all.pipelineLow, 100000 + 0 + 50000 + 200000 + 80000 + 10000)
  assert.equal(all.pipelineHigh, 120000 + 0 + 50000 + 250000 + 80000 + 10000)

  // Every breakdown sums to the same total.
  assert.equal(
    result.statusBreakdown.reduce((sum, row) => sum + row.count, 0),
    all.total,
  )
  // All open statuses are represented.
  for (const status of OPEN_STATUSES) {
    assert.ok(result.statusBreakdown.find((row) => row.status === status).count >= 1)
  }

  // Rolling 30-day comparison: last 30 days (a, b, c) = 3 vs prior 30 (d, i, j) = 3.
  assert.equal(result.totals.last30.total, 3)
  assert.equal(result.totals.prior30.total, 3)
  assert.equal(result.totals.deltaTotalPct, 0)

  // 24 monthly buckets in chronological order, all ten records accounted for.
  assert.equal(result.trend.buckets.length, 24)
  assert.equal(
    result.trend.buckets.reduce((sum, bucket) => sum + bucket.count, 0),
    all.total,
  )
  // Accepted count per bucket is tracked for tooltips.
  assert.equal(
    result.trend.buckets.reduce((sum, bucket) => sum + bucket.accepted, 0),
    2,
  )
})

test('Nairobi month boundaries and range windows are respected', () => {
  // 2026-01-31T22:30Z is 2026-02-01 01:30 in Nairobi.
  const requests = [
    request({ id: 'x1', reference: 'REN-2026-00011', created_at: '2026-01-31T22:30:00.000Z' }),
    request({ id: 'x2', reference: 'REN-2026-00012', created_at: '2026-01-31T20:30:00.000Z' }),
    request({ id: 'x3', reference: 'REN-2026-00013', created_at: '2026-06-15T09:00:00.000Z' }),
    // Older than every offered range.
    request({ id: 'x4', reference: 'REN-2024-00001', created_at: '2024-01-15T09:00:00.000Z' }),
  ]
  const now = Date.parse('2026-06-15T12:00:00.000Z')

  const six = aggregateAnalytics({ requests, now, range: '6m' })
  assert.equal(six.trend.buckets.length, 6)
  assert.equal(six.trend.rangeKey, '6m')
  const sixCount = six.trend.buckets.reduce((sum, bucket) => sum + bucket.count, 0)
  // Six-month window is Jan–Jun 2026, so the 2024 record is excluded from trend
  // but still included in all-time totals.
  assert.equal(sixCount, 3)
  assert.equal(six.totals.allTime.total, 4)

  const twelve = aggregateAnalytics({ requests, now, range: '12m' })
  const feb = twelve.trend.buckets.find((bucket) => bucket.key === '2026-02')
  const jan = twelve.trend.buckets.find((bucket) => bucket.key === '2026-01')
  assert.equal(feb.count, 1)
  assert.equal(jan.count, 1)

  const twentyFour = aggregateAnalytics({ requests, now, range: '24m' })
  assert.equal(twentyFour.trend.buckets.length, 24)
  assert.equal(twentyFour.trend.buckets.at(-1).key, '2026-06')

  // Unknown ranges fall back to 12 months and report the resolved range.
  const fallback = aggregateAnalytics({ requests, now, range: 'bogus' })
  assert.equal(fallback.range.key, '12m')
  assert.equal(fallback.trend.buckets.length, 12)
  assert.deepEqual(Object.keys(ANALYTICS_RANGES), ['6m', '12m', '24m'])
})

test('comparison deltas are only produced when reliable prior-period data exists', () => {
  const now = Date.parse('2026-06-15T12:00:00.000Z')
  const requests = [
    request({ id: 'n1', reference: 'REN-2026-00021', created_at: '2026-06-10T09:00:00.000Z' }),
    request({ id: 'n2', reference: 'REN-2026-00022', created_at: '2026-06-09T09:00:00.000Z' }),
    request({ id: 'n3', reference: 'REN-2026-00023', created_at: '2026-06-08T09:00:00.000Z' }),
    request({ id: 'p1', reference: 'REN-2026-00024', created_at: '2026-05-01T09:00:00.000Z' }),
  ]
  const result = aggregateAnalytics({ requests, now, range: '6m' })
  assert.equal(result.totals.last30.total, 3)
  assert.equal(result.totals.prior30.total, 1)
  assert.equal(result.totals.deltaTotalPct, 200)
})

test('service demand deduplicates selections and ignores unknown categories', () => {
  const result = aggregateAnalytics({
    requests: [
      request({ id: 's1', reference: 'REN-2026-00031' }),
      request({ id: 's2', reference: 'REN-2026-00032' }),
    ],
    services: [
      { request_id: 's1', service_key: 'kitchens' },
      { request_id: 's1', service_key: 'kitchens' },
      { request_id: 's1', service_key: 'wardrobes' },
      { request_id: 's2', service_key: 'kitchens' },
      { request_id: 's2', service_key: 'not-a-service' },
    ],
    now: NOW,
  })
  assert.equal(result.services.length, 5)
  const kitchens = result.services.find((service) => service.key === 'kitchens')
  const wardrobes = result.services.find((service) => service.key === 'wardrobes')
  assert.equal(kitchens.count, 2)
  assert.equal(kitchens.share, 1)
  assert.equal(wardrobes.count, 1)
  assert.equal(wardrobes.share, 0.5)
  assert.ok(!result.services.some((service) => service.key === 'not-a-service'))
})
