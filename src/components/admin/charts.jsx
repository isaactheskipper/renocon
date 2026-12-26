import { useMemo, useRef, useState } from 'react'
import { useElementWidth } from './hooks.jsx'
import { STATUS_COLORS, formatKesRange, formatPercent } from './format.js'

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

function buildTicks(maxValue) {
  const target = Math.max(0, Number(maxValue) || 0)
  if (target === 0) return { top: 4, ticks: [0, 1, 2, 3, 4] }
  const rough = target / 4
  const magnitude = 10 ** Math.floor(Math.log10(rough))
  const normalised = rough / magnitude
  const rawStep = (normalised <= 1 ? 1 : normalised <= 2 ? 2 : normalised <= 2.5 ? 2.5 : normalised <= 5 ? 5 : 10) * magnitude
  const step = Math.max(1, Math.ceil(rawStep))
  const top = Math.max(step * 4, Math.ceil(target / step) * step)
  const ticks = []
  for (let value = 0; value <= top; value += step) ticks.push(value)
  return { top, ticks }
}

/* ----------------------------------------------------------------------- */
/* Trend bars                                                              */
/* ----------------------------------------------------------------------- */

export function TrendChart({ buckets = [], refreshing = false }) {
  const wrapRef = useRef(null)
  const width = useElementWidth(wrapRef, 640)
  const [active, setActive] = useState(-1)

  const count = buckets.length
  const height = 296
  const pad = { top: 20, right: 8, bottom: 40, left: 38 }
  const innerW = Math.max(200, width - pad.left - pad.right)
  const innerH = height - pad.top - pad.bottom
  const baseY = pad.top + innerH

  const maxCount = useMemo(
    () => buckets.reduce((max, bucket) => Math.max(max, bucket.count || 0), 0),
    [buckets],
  )
  const { top, ticks } = useMemo(() => buildTicks(maxCount), [maxCount])
  const slot = innerW / Math.max(1, count)
  const barW = Math.max(3, Math.min(28, slot * (count > 16 ? 0.48 : 0.42)))
  const totalCount = useMemo(
    () => buckets.reduce((sum, bucket) => sum + (bucket.count || 0), 0),
    [buckets],
  )

  // Keep month labels readable when bars get narrow (for example 12 or 24
  // months on a phone). Year-start months are always labelled so the
  // calendar context stays clear.
  const labelStep = Math.max(count > 16 ? 2 : 1, Math.ceil(30 / Math.max(slot, 1)))

  const activeBucket = active >= 0 ? buckets[active] : null
  const activeCenter = active >= 0 ? pad.left + slot * (active + 0.5) : 0
  const activeBarTop = activeBucket
    ? pad.top + innerH * (1 - (activeBucket.count || 0) / top)
    : 0
  const tooltipLeft = Math.min(Math.max(activeCenter, 104), Math.max(104, width - 104))
  const tooltipTop = Math.max(2, activeBarTop - 86)

  return (
    <div
      ref={wrapRef}
      className={`adm-trend${refreshing ? ' is-refreshing' : ''}`}
      aria-busy={refreshing ? 'true' : undefined}
    >
      <svg
        className="adm-trend__svg"
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role="group"
        aria-label={`Monthly enquiries for the last ${count} months`}
      >
        <defs>
          <linearGradient id="admTrendBar" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--adm-coral)" />
            <stop offset="14%" stopColor="var(--adm-accent-light)" />
            <stop offset="54%" stopColor="var(--adm-accent)" />
            <stop offset="100%" stopColor="var(--adm-accent-deep)" />
          </linearGradient>
          <linearGradient id="admTrendBarActive" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--adm-accent-pale)" />
            <stop offset="16%" stopColor="var(--adm-coral)" />
            <stop offset="48%" stopColor="var(--adm-accent-light)" />
            <stop offset="82%" stopColor="var(--adm-accent)" />
            <stop offset="100%" stopColor="var(--adm-accent-deep)" />
          </linearGradient>
        </defs>

        {ticks.map((tick) => {
          const y = pad.top + innerH * (1 - tick / top)
          return (
            <g key={tick}>
              <line
                x1={pad.left}
                x2={width - pad.right}
                y1={y}
                y2={y}
                stroke={tick === 0 ? 'rgba(244,239,231,0.16)' : 'rgba(244,239,231,0.075)'}
                strokeDasharray={tick === 0 ? undefined : '3 5'}
              />
              <text
                x={pad.left - 9}
                y={y + 3.5}
                textAnchor="end"
                fontSize="10.5"
                fill="#9c9792"
              >
                {tick}
              </text>
            </g>
          )
        })}

        {active >= 0 ? (
          <rect
            x={pad.left + slot * active + 1}
            y={pad.top - 4}
            width={Math.max(4, slot - 2)}
            height={innerH + 8}
            rx={9}
            className="adm-trend__active-col"
          />
        ) : null}

        {buckets.map((bucket, index) => {
          const value = bucket.count || 0
          const cx = pad.left + slot * (index + 0.5)
          const barTop = pad.top + innerH * (1 - value / top)
          const barHeight = Math.max(0, baseY - barTop)
          const isActive = active === index
          const showYear = index === 0 || bucket.month === 1
          const showLabel = showYear || index % labelStep === 0 || index === count - 1
          return (
            <g key={bucket.key}>
              {value > 0 ? (
                <rect
                  className={`adm-trend__bar${isActive ? ' is-active' : ''}`}
                  x={cx - barW / 2}
                  y={barTop}
                  width={barW}
                  height={barHeight}
                  rx={Math.min(6, barW / 2)}
                  fill={isActive ? 'url(#admTrendBarActive)' : 'url(#admTrendBar)'}
                  style={{ '--i': index }}
                />
              ) : (
                <rect
                  x={cx - barW / 2}
                  y={baseY - 3}
                  width={barW}
                  height={3}
                  rx={1.5}
                  fill="rgba(244,239,231,0.15)"
                />
              )}
              {showLabel ? (
                <>
                  <text
                    x={cx}
                    y={baseY + 19}
                    textAnchor="middle"
                    fontSize="10.5"
                    fill={isActive ? '#f4efe7' : '#9c9792'}
                  >
                    {bucket.label}
                  </text>
                  {showYear ? (
                    <text
                      x={cx}
                      y={baseY + 32}
                      textAnchor="middle"
                      fontSize="9.5"
                      fill="rgba(244,239,231,0.52)"
                    >
                      {bucket.year}
                    </text>
                  ) : null}
                </>
              ) : null}
            </g>
          )
        })}

        {buckets.map((bucket, index) => {
          const cx = pad.left + slot * (index + 0.5)
          const value = bucket.count || 0
          const label = `${MONTH_NAMES[bucket.month - 1]} ${bucket.year}: ${value} ${
            value === 1 ? 'enquiry' : 'enquiries'
          }`
          return (
            <rect
              key={`hit-${bucket.key}`}
              className="adm-trend__hit"
              x={pad.left + slot * index}
              y={pad.top - 6}
              width={slot}
              height={innerH + 12}
              fill="transparent"
              tabIndex={0}
              role="img"
              aria-label={label}
              onMouseEnter={() => setActive(index)}
              onMouseLeave={() => setActive((current) => (current === index ? -1 : current))}
              onFocus={() => setActive(index)}
              onBlur={() => setActive((current) => (current === index ? -1 : current))}
            />
          )
        })}
      </svg>

      {activeBucket ? (
        <div
          className="adm-tooltip"
          style={{ left: `${tooltipLeft}px`, top: `${tooltipTop}px` }}
          role="status"
        >
          <p className="adm-tooltip__title">
            {MONTH_NAMES[activeBucket.month - 1]} {activeBucket.year}
          </p>
          <p className="adm-tooltip__value">
            {activeBucket.count} {activeBucket.count === 1 ? 'enquiry' : 'enquiries'}
          </p>
          <dl className="adm-tooltip__rows">
            <div>
              <dt>Pipeline value</dt>
              <dd>{formatKesRange(activeBucket.valueLow, activeBucket.valueHigh)}</dd>
            </div>
            {activeBucket.accepted > 0 ? (
              <div>
                <dt>Accepted</dt>
                <dd>{activeBucket.accepted}</dd>
              </div>
            ) : null}
          </dl>
        </div>
      ) : null}

      {totalCount === 0 ? (
        <p className="adm-trend__empty" role="status">
          No enquiries were received in the last {count} months.
        </p>
      ) : null}
    </div>
  )
}

/* ----------------------------------------------------------------------- */
/* Status donut                                                            */
/* ----------------------------------------------------------------------- */

export function StatusDonut({ breakdown = [], total = 0, onSelectStatus }) {
  const [activeStatus, setActiveStatus] = useState(null)
  const size = 180
  const center = size / 2
  const radius = 62
  const stroke = 16
  const circumference = 2 * Math.PI * radius

  const segments = useMemo(() => {
    const safeTotal = breakdown.reduce((sum, row) => sum + (row.count || 0), 0)
    if (!safeTotal) return []
    let cumulative = 0
    return breakdown
      .filter((row) => row.count > 0)
      .map((row) => {
        const fraction = row.count / safeTotal
        const start = cumulative
        cumulative += fraction
        return { ...row, fraction, start }
      })
  }, [breakdown])

  const gap = segments.length > 1 ? 3 : 0
  const activeRow = activeStatus ? breakdown.find((row) => row.status === activeStatus) : null
  const displayCount = activeRow ? activeRow.count : total
  const displayLabel = activeRow ? activeRow.status : 'All enquiries'
  const displayShare = activeRow && total > 0 ? formatPercent(activeRow.count / total) : null

  return (
    <div className="adm-status__body">
      <div className="adm-donut">
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          role="img"
          aria-label={`Status breakdown across ${total} ${total === 1 ? 'enquiry' : 'enquiries'}`}
        >
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke="rgba(244,239,231,0.085)"
            strokeWidth={stroke}
          />
          <g transform={`rotate(-90 ${center} ${center})`} className="adm-donut__ring">
            {segments.map((segment) => {
              const length = Math.max(segment.fraction * circumference - gap, 0.5)
              const dash = segments.length === 1 ? circumference : length
              const offset = -(segment.start * circumference)
              const isActive = activeStatus === segment.status
              const dimmed = activeStatus && !isActive
              return (
                <circle
                  key={segment.status}
                  cx={center}
                  cy={center}
                  r={radius}
                  fill="none"
                  stroke={STATUS_COLORS[segment.status] || STATUS_COLORS.Closed}
                  strokeWidth={isActive ? stroke + 3 : stroke}
                  strokeDasharray={`${dash} ${circumference - dash}`}
                  strokeDashoffset={offset}
                  opacity={dimmed ? 0.32 : 1}
                  className="adm-donut__segment"
                  onMouseEnter={() => setActiveStatus(segment.status)}
                  onMouseLeave={() => setActiveStatus((current) => (current === segment.status ? null : current))}
                  onClick={() => onSelectStatus?.(segment.status)}
                />
              )
            })}
          </g>
        </svg>
        <div className="adm-donut__center" aria-hidden="true">
          <span className="adm-donut__count">{displayCount}</span>
          <span className="adm-donut__label">{displayLabel}</span>
          {displayShare ? <span className="adm-donut__share">{displayShare}</span> : null}
        </div>
      </div>

      <ul className="adm-legend">
        {breakdown.map((row) => {
          const active = activeStatus === row.status
          return (
            <li key={row.status}>
              <button
                type="button"
                className={`adm-legend__item${active ? ' is-active' : ''}${row.count === 0 ? ' is-zero' : ''}`}
                onMouseEnter={() => setActiveStatus(row.status)}
                onMouseLeave={() => setActiveStatus((current) => (current === row.status ? null : current))}
                onFocus={() => setActiveStatus(row.status)}
                onBlur={() => setActiveStatus((current) => (current === row.status ? null : current))}
                onClick={() => onSelectStatus?.(row.status)}
                aria-label={`Show ${row.status} enquiries: ${row.count} of ${total}`}
              >
                <span
                  className="adm-legend__dot"
                  style={{ background: STATUS_COLORS[row.status] || STATUS_COLORS.Closed }}
                  aria-hidden="true"
                />
                <span className="adm-legend__name">{row.status}</span>
                <span className="adm-legend__count">{row.count}</span>
                <span className="adm-legend__share">{formatPercent(row.share || 0)}</span>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/* ----------------------------------------------------------------------- */
/* KPI mini visuals                                                        */
/* ----------------------------------------------------------------------- */

export function MiniBars({ values = [], label }) {
  const list = values.length ? values : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
  const max = list.reduce((highest, value) => Math.max(highest, value || 0), 0)
  return (
    <div className="adm-minibars" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : 'true'}>
      {list.map((value, index) => {
        const safe = value || 0
        const height = max > 0 && safe > 0 ? Math.max(12, (safe / max) * 100) : 0
        return (
          <span
            key={index}
            className={safe > 0 ? undefined : 'is-zero'}
            style={{ height: safe > 0 ? `${height}%` : '3px', '--i': index }}
          />
        )
      })}
    </div>
  )
}

export function ShareMeter({ segments = [], label }) {
  const total = segments.reduce((sum, segment) => sum + Math.max(0, segment.value || 0), 0)
  return (
    <div className="adm-meter" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : 'true'}>
      {total > 0
        ? segments.map((segment, index) => {
            const value = Math.max(0, segment.value || 0)
            if (!value) return null
            return (
              <span
                key={segment.key || index}
                className={`adm-meter__seg adm-meter__seg--${segment.tone || 'accent'}`}
                style={{ width: `${(value / total) * 100}%`, '--i': index }}
              />
            )
          })
        : null}
    </div>
  )
}
