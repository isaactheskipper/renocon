import { useEffect, useRef, useState } from 'react'
import { ApiError } from '../../lib/builderApi'
import { adminRequest } from '../../lib/adminApi'
import { AnimatedNumber } from './hooks.jsx'
import Icon from './icons.jsx'
import { Alert, EmptyState, Segmented, Skeleton, StatusPill } from './ui.jsx'
import { MiniBars, ShareMeter, StatusDonut, TrendChart } from './charts.jsx'
import {
  formatDate,
  formatKesCompact,
  formatKesRange,
  formatPercent,
  formatTime,
  pluralize,
  quoteValueCompact,
} from './format.js'

const RANGE_OPTIONS = [
  { value: '6m', label: '6M', ariaLabel: 'Show the last 6 months' },
  { value: '12m', label: '12M', ariaLabel: 'Show the last 12 months' },
  { value: '24m', label: '24M', ariaLabel: 'Show the last 24 months' },
]

function DeltaNote({ delta, last30Total }) {
  if (delta == null) {
    return (
      <span className="adm-kpi__note">
        {last30Total === 0
          ? 'No enquiries in the last 30 days'
          : `${pluralize(last30Total, 'enquiry', 'enquiries')} in the last 30 days`}
      </span>
    )
  }
  const direction = delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat'
  const icon = direction === 'up' ? 'arrowUpRight' : direction === 'down' ? 'arrowDownRight' : 'arrowRight'
  return (
    <span className="adm-kpi__delta-wrap">
      <span className={`adm-delta adm-delta--${direction}`}>
        <Icon name={icon} size={12} strokeWidth={2} />
        {delta > 0 ? '+' : ''}
        {delta}%
      </span>
      <span className="adm-kpi__note">vs previous 30 days</span>
    </span>
  )
}

function KpiCard({ index, label, tag, hint, value, valueClass = '', caption, visual }) {
  return (
    <article className="adm-kpi adm-reveal" style={{ '--i': index }} title={hint}>
      <div className="adm-kpi__top">
        <span className="adm-kpi__label">{label}</span>
        {tag ? <span className="adm-kpi__tag">{tag}</span> : null}
      </div>
      <div className={`adm-kpi__value ${valueClass}`.trim()}>{value}</div>
      <div className="adm-kpi__caption">{caption}</div>
      <div className="adm-kpi__visual">{visual}</div>
    </article>
  )
}

function OverviewSkeleton() {
  return (
    <div className="adm-page" aria-busy="true" aria-label="Loading overview">
      <div className="adm-pagehead">
        <div className="adm-pagehead__text">
          <Skeleton className="adm-skeleton--pill" />
          <Skeleton className="adm-skeleton--title" />
          <Skeleton className="adm-skeleton--line" />
        </div>
      </div>
      <div className="adm-kpi-grid">
        {[0, 1, 2, 3, 4].map((item) => (
          <div className="adm-kpi adm-kpi--skeleton" key={item}>
            <Skeleton className="adm-skeleton--label" />
            <Skeleton className="adm-skeleton--value" />
            <Skeleton className="adm-skeleton--line" />
            <Skeleton className="adm-skeleton--bars" />
          </div>
        ))}
      </div>
      <div className="adm-charts">
        <div className="adm-panel adm-panel--skeleton">
          <Skeleton className="adm-skeleton--label" />
          <Skeleton className="adm-skeleton--chart" />
        </div>
        <div className="adm-panel adm-panel--skeleton">
          <Skeleton className="adm-skeleton--label" />
          <Skeleton className="adm-skeleton--chart" />
        </div>
      </div>
      <div className="adm-lower">
        <div className="adm-panel adm-panel--skeleton">
          <Skeleton className="adm-skeleton--label" />
          <Skeleton className="adm-skeleton--rows" />
        </div>
        <div className="adm-panel adm-panel--skeleton">
          <Skeleton className="adm-skeleton--label" />
          <Skeleton className="adm-skeleton--rows" />
        </div>
      </div>
      <span className="adm-sr-only" role="status">Loading dashboard analytics…</span>
    </div>
  )
}

export default function OverviewView({
  onUnauthorized,
  onOpenEnquiry,
  onFilterStatus,
  onViewAllEnquiries,
}) {
  const [range, setRange] = useState('12m')
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const hasDataRef = useRef(false)

  useEffect(() => {
    let alive = true
    if (hasDataRef.current) setRefreshing(true)
    else setLoading(true)
    setError('')

    adminRequest(`/analytics?range=${encodeURIComponent(range)}`)
      .then((result) => {
        if (!alive) return
        hasDataRef.current = true
        setData(result)
      })
      .catch((err) => {
        if (!alive) return
        if (err instanceof ApiError && err.status === 401) {
          onUnauthorized()
          return
        }
        setError(err?.message || 'Could not load dashboard analytics.')
      })
      .finally(() => {
        if (!alive) return
        setLoading(false)
        setRefreshing(false)
      })

    return () => {
      alive = false
    }
  }, [range, reloadKey, onUnauthorized])

  const retry = () => setReloadKey((key) => key + 1)

  if (loading && !data) {
    return <OverviewSkeleton />
  }

  if (!data) {
    return (
      <div className="adm-page">
        <div className="adm-pagehead">
          <div className="adm-pagehead__text">
            <p className="adm-eyebrow">Dashboard</p>
            <h1>Overview</h1>
          </div>
        </div>
        <div className="adm-panel">
          <Alert tone="error" className="adm-alert--stacked">
            <p><strong>Analytics could not be loaded.</strong></p>
            <p>{error || 'The analytics service did not respond.'}</p>
          </Alert>
          <div className="adm-panel__actionrow">
            <button type="button" className="adm-btn adm-btn--primary" onClick={retry}>
              <Icon name="refresh" size={15} />
              Try again
            </button>
          </div>
        </div>
      </div>
    )
  }

  const totals = data.totals.allTime
  const last30 = data.totals.last30
  const buckets = data.trend.buckets
  const underReview = Math.max((totals.awaitingReview || 0) - (totals.newCount || 0), 0)
  const notNew = Math.max((totals.total || 0) - (totals.newCount || 0), 0)
  const notAwaiting = Math.max((totals.total || 0) - (totals.awaitingReview || 0), 0)
  const otherDecided = Math.max((totals.total || 0) - (totals.accepted || 0) - (totals.declined || 0), 0)
  const rangeTotal = buckets.reduce((sum, bucket) => sum + (bucket.count || 0), 0)
  const pipelineRange = totals.pipelineHigh > totals.pipelineLow
  const hasServices = data.services.some((service) => service.count > 0)

  const pipelineValue = pipelineRange ? (
    <>
      <AnimatedNumber value={totals.pipelineLow} format={(value) => formatKesCompact(value)} />
      <span className="adm-kpi__range">
        {' '}
        – {formatKesCompact(totals.pipelineHigh).replace(/^KES\s*/i, '')}
      </span>
    </>
  ) : (
    <AnimatedNumber value={totals.pipelineHigh} format={(value) => formatKesCompact(value)} />
  )

  return (
    <div className="adm-page">
      <header className="adm-pagehead">
        <div className="adm-pagehead__text">
          <p className="adm-eyebrow">Dashboard</p>
          <h1>Overview</h1>
          <p className="adm-pagehead__lede">
            Enquiries, quotations and service demand across the Renocon Project Builder.
          </p>
        </div>
        <div className="adm-pagehead__actions">
          <span className="adm-updated">
            <Icon name="clock" size={14} />
            Updated {formatTime(data.generatedAt)}
          </span>
          <button
            type="button"
            className="adm-btn adm-btn--ghost adm-btn--sm"
            onClick={retry}
            disabled={refreshing || loading}
          >
            <Icon name="refresh" size={15} className={refreshing ? 'is-spinning' : ''} />
            {refreshing ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      </header>

      {error ? (
        <Alert tone="error" className="adm-alert--inline">
          <p>
            {error} Showing the most recently loaded figures.{' '}
            <button type="button" className="adm-inlinebtn" onClick={retry}>Retry</button>
          </p>
        </Alert>
      ) : null}

      <section className="adm-kpi-grid" aria-label="Key metrics">
        <KpiCard
          index={0}
          label="Total enquiries"
          tag="All time"
          hint="Every quotation request received across all statuses."
          value={<AnimatedNumber value={totals.total} format={(value) => Math.round(value).toLocaleString('en-KE')} />}
          caption={<DeltaNote delta={data.totals.deltaTotalPct} last30Total={last30.total} />}
          visual={<MiniBars values={buckets.map((bucket) => bucket.count)} />}
        />
        <KpiCard
          index={1}
          label="New enquiries"
          tag="Status: New"
          hint="Requests currently in the New status and not yet moved into review."
          value={<AnimatedNumber value={totals.newCount} format={(value) => Math.round(value).toLocaleString('en-KE')} />}
          caption={
            <span className="adm-kpi__note">
              {totals.total > 0
                ? `${formatPercent(totals.newCount / totals.total)} of all enquiries`
                : 'No enquiries received yet'}
            </span>
          }
          visual={
            <ShareMeter
              segments={[
                { key: 'new', value: totals.newCount, tone: 'accent' },
                { key: 'other', value: notNew, tone: 'muted' },
              ]}
            />
          }
        />
        <KpiCard
          index={2}
          label="Awaiting review"
          tag="Triage"
          hint="Enquiries in the New or Under Review statuses that have not yet been prepared or sent."
          value={<AnimatedNumber value={totals.awaitingReview} format={(value) => Math.round(value).toLocaleString('en-KE')} />}
          caption={
            <span className="adm-kpi__note">
              {totals.total > 0
                ? `${totals.newCount} in New · ${underReview} in Under Review`
                : 'Nothing awaiting review'}
            </span>
          }
          visual={
            <ShareMeter
              segments={[
                { key: 'new', value: totals.newCount, tone: 'accent' },
                { key: 'review', value: underReview, tone: 'amber' },
                { key: 'rest', value: notAwaiting, tone: 'muted' },
              ]}
            />
          }
        />
        <KpiCard
          index={3}
          label="Accepted quotations"
          tag="Won"
          hint="Requests with status Accepted. Win rate is accepted divided by accepted plus declined; shown only once a decision exists."
          value={<AnimatedNumber value={totals.accepted} format={(value) => Math.round(value).toLocaleString('en-KE')} />}
          caption={
            <span className="adm-kpi__note">
              {totals.winRate != null
                ? `${formatPercent(totals.winRate)} win rate across ${pluralize(totals.decided, 'decision')}`
                : 'No accepted or declined decisions yet'}
            </span>
          }
          visual={
            <ShareMeter
              segments={[
                { key: 'accepted', value: totals.accepted, tone: 'green' },
                { key: 'declined', value: totals.declined, tone: 'red' },
                { key: 'other', value: otherDecided, tone: 'muted' },
              ]}
            />
          }
        />
        <KpiCard
          index={4}
          label="Pipeline value"
          tag="Estimated"
          valueClass="adm-kpi__value--range"
          hint="Indicative value of open enquiries: New, Under Review, Awaiting More Information, Quotation Prepared and Sent to Customer. This is a pipeline estimate, not confirmed revenue."
          value={pipelineValue}
          caption={
            <span className="adm-kpi__note">
              {totals.open === 0
                ? 'No open enquiries'
                : `${pluralize(totals.open, 'open enquiry', 'open enquiries')}${
                    totals.openUnpriced > 0
                      ? ` · ${totals.openUnpriced} need manual pricing`
                      : ''
                  }`}
            </span>
          }
          visual={<MiniBars values={buckets.map((bucket) => bucket.valueHigh)} />}
        />
      </section>

      <div className="adm-charts">
        <section className="adm-panel adm-panel--glow adm-trendpanel" aria-labelledby="adm-trend-title">
          <div className="adm-panel__head">
            <div className="adm-panel__heading">
              <span className="adm-panel__icon" aria-hidden="true"><Icon name="chart" size={18} /></span>
              <div>
                <h2 id="adm-trend-title">Enquiry trends</h2>
                <p>Monthly volume · {data.range.label.toLowerCase()}</p>
              </div>
            </div>
            <Segmented
              options={RANGE_OPTIONS}
              value={range}
              onChange={setRange}
              ariaLabel="Trend period"
              disabled={refreshing}
            />
          </div>
          <TrendChart buckets={buckets} refreshing={refreshing} />
          <div className="adm-panel__foot">
            <span>{pluralize(rangeTotal, 'enquiry', 'enquiries')} in this period</span>
            <span className="adm-panel__foot-dim">Months shown in Nairobi time (EAT)</span>
          </div>
        </section>

        <section className="adm-panel adm-panel--glow adm-statuspanel" aria-labelledby="adm-status-title">
          <div className="adm-panel__head">
            <div className="adm-panel__heading">
              <span className="adm-panel__icon" aria-hidden="true"><Icon name="donut" size={18} /></span>
              <div>
                <h2 id="adm-status-title">Quotation status</h2>
                <p>All {pluralize(totals.total, 'enquiry', 'enquiries')} · select a status to filter</p>
              </div>
            </div>
            <span className="adm-chip">All time</span>
          </div>
          <StatusDonut
            breakdown={data.statusBreakdown}
            total={totals.total}
            onSelectStatus={onFilterStatus}
          />
        </section>
      </div>

      <div className="adm-lower">
        <section className="adm-panel adm-panel--glow adm-services" aria-labelledby="adm-services-title">
          <div className="adm-panel__head">
            <div className="adm-panel__heading">
              <span className="adm-panel__icon" aria-hidden="true"><Icon name="layers" size={18} /></span>
              <div>
                <h2 id="adm-services-title">Service demand</h2>
                <p>Requests that included each service</p>
              </div>
            </div>
          </div>

          {hasServices ? (
            <ul className="adm-service-list">
              {data.services.map((service, index) => (
                <li className="adm-service-row" key={service.key}>
                  <div className="adm-service-row__top">
                    <span className="adm-service-row__name">
                      <span className="adm-service-row__rank" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
                      {service.label}
                    </span>
                    <span className="adm-service-row__meta">
                      <strong>{service.count}</strong> {service.count === 1 ? 'request' : 'requests'}
                      <span className="adm-service-row__share">{formatPercent(service.share)}</span>
                    </span>
                  </div>
                  <div className="adm-service-row__track" aria-hidden="true">
                    <span
                      className="adm-service-row__fill"
                      style={{ width: `${Math.min(100, (service.share || 0) * 100)}%`, '--i': index }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon="layers" title="No service selections yet">
              Service demand appears here as soon as enquiries are submitted through the Project Builder.
            </EmptyState>
          )}

          <p className="adm-panel__foot adm-panel__foot--note">
            Share is calculated from all enquiries. One enquiry can include more than one service.
          </p>
        </section>

        <section className="adm-panel adm-panel--glow adm-recent" aria-labelledby="adm-recent-title">
          <div className="adm-panel__head">
            <div className="adm-panel__heading">
              <span className="adm-panel__icon" aria-hidden="true"><Icon name="inbox" size={18} /></span>
              <div>
                <h2 id="adm-recent-title">Recent enquiries</h2>
                <p>Latest submissions from the Project Builder</p>
              </div>
            </div>
            <button type="button" className="adm-linkbtn adm-linkbtn--arrow" onClick={onViewAllEnquiries}>
              View all enquiries
              <Icon name="arrowRight" size={15} />
            </button>
          </div>

          {data.recent.length === 0 ? (
            <EmptyState icon="inbox" title="No enquiries yet">
              New submissions will appear here as soon as the first enquiry is received.
            </EmptyState>
          ) : (
            <ul className="adm-recent__list">
              {data.recent.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className="adm-recent__row"
                    onClick={() => onOpenEnquiry(item.id)}
                    aria-label={`Open enquiry ${item.reference} from ${item.customerName}`}
                  >
                    <span className="adm-recent__who">
                      <span className="adm-recent__name">{item.customerName}</span>
                      <span className="adm-recent__meta">
                        <span className="adm-recent__ref">{item.reference}</span>
                        <span aria-hidden="true"> · </span>
                        {item.projectTypeLabel}
                        <span className="adm-recent__meta-date">
                          <span aria-hidden="true"> · </span>
                          {formatDate(item.createdAt)}
                        </span>
                      </span>
                    </span>
                    <span className="adm-recent__date">{formatDate(item.createdAt)}</span>
                    <span
                      className={`adm-recent__value${item.manualAssessmentRequired ? ' is-manual' : ''}`}
                      title={
                        item.manualAssessmentRequired
                          ? 'Manual assessment required'
                          : formatKesRange(item.total, item.totalHigh)
                      }
                    >
                      {quoteValueCompact(item)}
                    </span>
                    <span className="adm-recent__status">
                      <StatusPill status={item.status} />
                    </span>
                    <span className="adm-recent__chev" aria-hidden="true">
                      <Icon name="chevronRight" size={16} />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {totals.total > data.recent.length ? (
            <div className="adm-panel__foot">
              <span>Showing the {data.recent.length} most recent of {pluralize(totals.total, 'enquiry', 'enquiries')}</span>
              <button type="button" className="adm-inlinebtn" onClick={onViewAllEnquiries}>
                Open all
              </button>
            </div>
          ) : null}
        </section>
      </div>
    </div>
  )
}
