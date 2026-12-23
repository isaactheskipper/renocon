import { useCallback, useEffect, useRef, useState } from 'react'
import { HOME_PATH } from '../data/content'
import { ApiError, apiRequest } from '../lib/builderApi'
import { QUOTATION_STATUSES, SERVICE_KEYS, SERVICE_LABELS } from '../../shared/builder-schema.js'
import { formatRange } from '../components/builder/EstimateBreakdown'
import { formatKes } from '../../shared/pricing-engine.js'

const STATUS_TONES = {
  New: 'new',
  'Under Review': 'review',
  'Awaiting More Information': 'awaiting',
  'Quotation Prepared': 'prepared',
  'Sent to Customer': 'sent',
  Accepted: 'accepted',
  Declined: 'declined',
  Closed: 'closed',
}

function formatDate(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return String(value)
  return date.toLocaleString('en-KE', { dateStyle: 'medium', timeStyle: 'short' })
}

function formatBytes(bytes) {
  const value = Number(bytes) || 0
  if (value < 1024) return `${value} B`
  if (value < 1024 * 1024) return `${Math.round(value / 1024)} KB`
  return `${(value / (1024 * 1024)).toFixed(1)} MB`
}

function BrandMark() {
  return (
    <span className="brand-wordmark" aria-hidden="true">
      <span className="brand-wordmark__name">Renocon</span>
      <span className="brand-wordmark__sub">Interiors &amp; Joinery</span>
    </span>
  )
}

function StatusPill({ status }) {
  return <span className={`status-pill status-pill--${STATUS_TONES[status] || 'closed'}`}>{status}</span>
}

/* ----------------------------------------------------------------------- */
/* Login                                                                   */
/* ----------------------------------------------------------------------- */

function AdminLogin({ onSuccess }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (event) => {
    event.preventDefault()
    if (busy) return
    setError('')
    setBusy(true)
    try {
      const data = await apiRequest('/admin/login', {
        method: 'POST',
        body: { email, password },
      })
      onSuccess(data.admin)
    } catch (err) {
      setError(err?.message || 'Sign-in failed. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="admin-login">
      <form className="admin-login__card" onSubmit={submit} noValidate>
        <p className="eyebrow">
          <span className="eyebrow__mark" aria-hidden="true" />
          Renocon Project Builder
        </p>
        <h1 className="admin-login__title">Quotation dashboard</h1>
        <p className="admin-login__lede">
          Protected area for authorised Renocon staff. Sign in to review quotation requests and
          provisional pricing settings.
        </p>

        {error ? (
          <div className="admin-alert admin-alert--error" role="alert">
            {error}
          </div>
        ) : null}

        <div className="bf-field">
          <label className="bf-label" htmlFor="admin-email">
            Email address
          </label>
          <input
            id="admin-email"
            className="bf-input"
            type="email"
            autoComplete="username"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </div>
        <div className="bf-field">
          <label className="bf-label" htmlFor="admin-password">
            Password
          </label>
          <input
            id="admin-password"
            className="bf-input"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </div>

        <button type="submit" className="btn btn--primary btn--large admin-login__submit" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
        <p className="admin-login__note">
          No default credentials exist. An administrator must create the first account with{' '}
          <code>node scripts/create-admin.mjs</code> or the <code>ADMIN_BOOTSTRAP_*</code>{' '}
          environment variables.
        </p>
        <a className="admin-login__back" href={HOME_PATH}>
          ← Back to the website
        </a>
      </form>
    </main>
  )
}

/* ----------------------------------------------------------------------- */
/* Quotation detail                                                        */
/* ----------------------------------------------------------------------- */

function QuoteDetail({ id, onBack, onChanged, onUnauthorized }) {
  const [request, setRequest] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const data = await apiRequest(`/admin/quotes/${id}`)
      setRequest(data.request)
      setStatus(data.request.status)
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized()
        return
      }
      setError(err?.message || 'Could not load this quotation request.')
    } finally {
      setLoading(false)
    }
  }, [id, onUnauthorized])

  useEffect(() => {
    load()
  }, [load])

  const saveStatus = async (event) => {
    event.preventDefault()
    if (saving) return
    setSaving(true)
    setError('')
    setSaved('')
    try {
      await apiRequest(`/admin/quotes/${id}/status`, {
        method: 'PATCH',
        body: { status, note },
      })
      setNote('')
      setSaved(`Status updated to “${status}”.`)
      await load()
      onChanged()
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized()
        return
      }
      setError(err?.message || 'Could not update the status.')
    } finally {
      setSaving(false)
    }
  }

  if (loading && !request) {
    return (
      <div className="admin-panel">
        <button type="button" className="text-btn admin-back" onClick={onBack}>
          ← All requests
        </button>
        <p className="admin-muted" role="status">
          Loading quotation request…
        </p>
      </div>
    )
  }

  if (error && !request) {
    return (
      <div className="admin-panel">
        <button type="button" className="text-btn admin-back" onClick={onBack}>
          ← All requests
        </button>
        <div className="admin-alert admin-alert--error" role="alert">
          {error}
        </div>
      </div>
    )
  }

  if (!request) return null
  const { estimate } = request

  return (
    <div className="admin-panel">
      <button type="button" className="text-btn admin-back" onClick={onBack}>
        ← All requests
      </button>

      <header className="admin-detail__head">
        <div>
          <p className="admin-detail__eyebrow">Quotation request</p>
          <h1 className="admin-detail__ref">{request.reference}</h1>
          <p className="admin-muted">
            Received {formatDate(request.createdAt)} · Last updated {formatDate(request.updatedAt)}
          </p>
        </div>
        <StatusPill status={request.status} />
      </header>

      {saved ? (
        <div className="admin-alert admin-alert--success" role="status">
          {saved}
        </div>
      ) : null}
      {error ? (
        <div className="admin-alert admin-alert--error" role="alert">
          {error}
        </div>
      ) : null}

      <div className="admin-detail__grid">
        <section className="admin-card">
          <h2 className="admin-card__title">Customer</h2>
          <dl className="admin-dl">
            <div>
              <dt>Full name</dt>
              <dd>{request.customer.fullName}</dd>
            </div>
            <div>
              <dt>Email</dt>
              <dd>
                <a href={`mailto:${request.customer.email}`}>{request.customer.email}</a>
              </dd>
            </div>
            <div>
              <dt>Phone</dt>
              <dd>
                <a href={`tel:${request.customer.phone}`}>{request.customer.phone}</a>
              </dd>
            </div>
            <div>
              <dt>Company</dt>
              <dd>{request.customer.company || 'Not provided'}</dd>
            </div>
          </dl>
        </section>

        <section className="admin-card">
          <h2 className="admin-card__title">Project</h2>
          <dl className="admin-dl">
            <div>
              <dt>Project type</dt>
              <dd>{request.projectTypeLabel}</dd>
            </div>
            <div>
              <dt>Location</dt>
              <dd>{request.details.location}</dd>
            </div>
            <div>
              <dt>Address or area</dt>
              <dd>{request.details.address}</dd>
            </div>
            <div>
              <dt>Budget range</dt>
              <dd>{request.details.budget || 'Not provided'}</dd>
            </div>
            <div>
              <dt>Project notes</dt>
              <dd>{request.details.notes || 'None'}</dd>
            </div>
          </dl>
        </section>

        <section className="admin-card admin-card--full">
          <h2 className="admin-card__title">Update status</h2>
          <form className="admin-status-form" onSubmit={saveStatus}>
            <div className="bf-field">
              <label className="bf-label" htmlFor="admin-status-select">
                Status
              </label>
              <select
                id="admin-status-select"
                className="bf-input bf-select"
                value={status}
                onChange={(event) => setStatus(event.target.value)}
              >
                {QUOTATION_STATUSES.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </div>
            <div className="bf-field admin-status-form__note">
              <label className="bf-label" htmlFor="admin-status-note">
                Internal note (optional)
              </label>
              <input
                id="admin-status-note"
                className="bf-input"
                type="text"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="e.g. Site visit booked for Tuesday"
                maxLength={1000}
              />
            </div>
            <button type="submit" className="btn btn--primary" disabled={saving}>
              {saving ? 'Updating…' : 'Update status'}
            </button>
          </form>
        </section>

        <section className="admin-card admin-card--full">
          <h2 className="admin-card__title">Estimate &amp; pricing snapshot</h2>
          <p className="admin-muted">
            Pricing configuration {request.pricingVersion}{' '}
            {request.pricingSnapshot?.status === 'APPROVED' ? '(APPROVED)' : '(UNAPPROVED)'} · snapshot
            preserved with this request
          </p>
          {estimate ? (
            <div className="admin-estimate">
              {estimate.manualAssessmentRequired ? (
                <div className="admin-alert admin-alert--error">
                  Manual assessment required — no automatic total was produced.
                </div>
              ) : (
                <dl className="admin-estimate__rows">
                  <div>
                    <dt>Base project cost</dt>
                    <dd>{formatRange(estimate.baseCost, estimate.baseCostHigh)}</dd>
                  </div>
                  {estimate.contingency?.applied ? (
                    <div>
                      <dt>Contingency allowance ({Math.round(estimate.contingency.rate * 100)}%)</dt>
                      <dd>{formatRange(estimate.contingency.amount, estimate.contingency.amountHigh)}</dd>
                    </div>
                  ) : null}
                  <div>
                    <dt>Estimated subtotal</dt>
                    <dd>{formatRange(estimate.subtotal, estimate.subtotalHigh)}</dd>
                  </div>
                  <div>
                    <dt>{estimate.vat?.label || 'VAT'}</dt>
                    <dd>
                      {estimate.vat?.enabled
                        ? formatRange(estimate.vat.amount, estimate.vat.amountHigh)
                        : 'Not applied'}
                    </dd>
                  </div>
                  <div className="admin-estimate__total">
                    <dt>Indicative total</dt>
                    <dd>
                      {estimate.hasRange
                        ? `${formatKes(estimate.total)} – ${formatKes(estimate.totalHigh)}`
                        : formatKes(estimate.total)}
                    </dd>
                  </div>
                </dl>
              )}
              {estimate.contingency?.applied ? (
                <p className="admin-muted">{estimate.contingency.explanation}</p>
              ) : null}
              {estimate.vat?.treatment ? <p className="admin-muted">{estimate.vat.treatment}</p> : null}
              {request.manualReviewReasons?.length > 0 ? (
                <>
                  <p className="admin-list-title">Items requiring manual review</p>
                  <ul className="admin-list">
                    {request.manualReviewReasons.map((reason) => (
                      <li key={reason}>{reason}</li>
                    ))}
                  </ul>
                </>
              ) : null}
            </div>
          ) : (
            <p className="admin-muted">No estimate snapshot found.</p>
          )}
        </section>

        <section className="admin-card admin-card--full">
          <h2 className="admin-card__title">Services &amp; specifications</h2>
          {request.services.map((service) => (
            <div className="admin-service" key={service.key}>
              <div className="admin-service__head">
                <h3>{service.label}</h3>
                <span className="admin-service__amount">
                  {service.lineItems.length > 0
                    ? formatRange(service.subtotal, service.subtotalHigh)
                    : 'Manual quotation'}
                </span>
              </div>
              <dl className="admin-specs">
                {service.specifications.map((row) => (
                  <div key={row.label}>
                    <dt>{row.label}</dt>
                    <dd>{row.value}</dd>
                  </div>
                ))}
              </dl>
              {service.lineItems.length > 0 ? (
                <div className="review-table-wrap">
                  <table className="review-table">
                    <thead>
                      <tr>
                        <th scope="col">Component</th>
                        <th scope="col">Qty</th>
                        <th scope="col">Unit rate</th>
                        <th scope="col">Line total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {service.lineItems.map((item) => (
                        <tr key={item.key}>
                          <td>
                            <span className="review-table__label">{item.label}</span>
                            {item.detail ? <span className="review-table__detail">{item.detail}</span> : null}
                          </td>
                          <td data-label="Qty">
                            {item.quantity ?? '—'}
                            {item.unit ? ` ${item.unit}` : ''}
                          </td>
                          <td data-label="Unit rate">
                            {item.unitRate != null
                              ? `${formatRange(item.unitRate, item.unitRateHigh)}${item.unit ? ` / ${item.unit}` : ''}`
                              : '—'}
                          </td>
                          <td data-label="Line total" className="review-table__amount">
                            {formatRange(item.amount, item.amountHigh)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
              {service.unquotedItems.length > 0 ? (
                <div className="admin-flags">
                  <p className="admin-list-title">For manual quotation</p>
                  <ul className="admin-list">
                    {service.unquotedItems.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          ))}
        </section>

        <section className="admin-card">
          <h2 className="admin-card__title">Attachments ({request.attachments.length})</h2>
          {request.attachments.length === 0 ? (
            <p className="admin-muted">No files were uploaded with this request.</p>
          ) : (
            <ul className="admin-files">
              {request.attachments.map((file) => (
                <li key={file.id}>
                  <span className={`admin-filebadge admin-filebadge--${file.kind}`}>
                    {file.kind === 'pdf' ? 'PDF' : 'IMG'}
                  </span>
                  <span className="admin-files__info">
                    <span className="admin-files__name">{file.originalName}</span>
                    <span className="admin-muted">
                      {formatBytes(file.sizeBytes)} · uploaded {formatDate(file.createdAt)}
                    </span>
                  </span>
                  <a
                    className="btn btn--ghost btn--small"
                    href={file.downloadUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Secure download
                  </a>
                </li>
              ))}
            </ul>
          )}
          <p className="admin-fineprint">
            Files are stored outside the public website and are served only through this
            authenticated endpoint.
          </p>
        </section>

        <section className="admin-card">
          <h2 className="admin-card__title">History &amp; notifications</h2>
          <p className="admin-list-title">Status history</p>
          <ul className="admin-history">
            {request.history.map((entry, index) => (
              <li key={`${entry.created_at}-${index}`}>
                <span className="admin-history__status">{entry.status}</span>
                <span className="admin-muted">
                  {formatDate(entry.created_at)} · {entry.changed_by || 'system'}
                  {entry.note ? ` — ${entry.note}` : ''}
                </span>
              </li>
            ))}
          </ul>
          <p className="admin-list-title">Email notifications</p>
          {request.notifications.length === 0 ? (
            <p className="admin-muted">No email attempts recorded.</p>
          ) : (
            <ul className="admin-history">
              {request.notifications.map((entry, index) => (
                <li key={`${entry.created_at}-${index}`}>
                  <span className={`admin-emailstatus admin-emailstatus--${entry.status}`}>
                    {entry.kind === 'internal' ? 'Internal' : 'Customer ack'} · {entry.status}
                  </span>
                  <span className="admin-muted">
                    {entry.recipient}
                    {entry.error ? ` — ${entry.error}` : ''}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}

/* ----------------------------------------------------------------------- */
/* Requests list                                                           */
/* ----------------------------------------------------------------------- */

function RequestsView({ onUnauthorized }) {
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const [data, setData] = useState({ items: [], total: 0, pages: 1 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selectedId, setSelectedId] = useState(null)
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim())
      setPage(1)
    }, 280)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  useEffect(() => {
    let alive = true
    setLoading(true)
    setError('')
    const params = new URLSearchParams()
    if (search) params.set('search', search)
    if (status) params.set('status', status)
    params.set('page', String(page))
    apiRequest(`/admin/quotes?${params.toString()}`)
      .then((result) => {
        if (!alive) return
        setData(result)
      })
      .catch((err) => {
        if (!alive) return
        if (err instanceof ApiError && err.status === 401) {
          onUnauthorized()
          return
        }
        setError(err?.message || 'Could not load quotation requests.')
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [search, status, page, refreshKey, onUnauthorized])

  if (selectedId) {
    return (
      <QuoteDetail
        id={selectedId}
        onBack={() => setSelectedId(null)}
        onChanged={() => setRefreshKey((key) => key + 1)}
        onUnauthorized={onUnauthorized}
      />
    )
  }

  return (
    <div className="admin-panel">
      <div className="admin-toolbar">
        <div className="admin-search">
          <label className="bf-label" htmlFor="admin-search-input">
            Search requests
          </label>
          <div className="admin-search__wrap">
            <input
              id="admin-search-input"
              className="bf-input"
              type="search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Reference, customer name, email or company"
            />
            {searchInput ? (
              <button
                type="button"
                className="text-btn"
                onClick={() => setSearchInput('')}
                aria-label="Clear search"
              >
                Clear
              </button>
            ) : null}
          </div>
        </div>
        <div className="admin-filter">
          <label className="bf-label" htmlFor="admin-status-filter">
            Filter by status
          </label>
          <select
            id="admin-status-filter"
            className="bf-input bf-select"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value)
              setPage(1)
            }}
          >
            <option value="">All statuses</option>
            {QUOTATION_STATUSES.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error ? (
        <div className="admin-alert admin-alert--error" role="alert">
          {error}
        </div>
      ) : null}

      <div className="admin-quotes-head">
        <p className="admin-muted" role="status">
          {loading ? 'Loading requests…' : `${data.total} ${data.total === 1 ? 'request' : 'requests'}`}
        </p>
      </div>

      {!loading && data.items.length === 0 && !error ? (
        <div className="admin-empty">
          <p className="admin-empty__title">No quotation requests match.</p>
          <p className="admin-muted">
            Try a different search or status filter. New submissions from the Project Builder appear
            here immediately.
          </p>
        </div>
      ) : null}

      <ul className="admin-quotes">
        {data.items.map((item) => (
          <li key={item.id}>
            <button type="button" className="admin-quote" onClick={() => setSelectedId(item.id)}>
              <span className="admin-quote__ref">
                {item.reference}
                <span className="admin-quote__date">{formatDate(item.createdAt)}</span>
              </span>
              <span className="admin-quote__customer">
                <span className="admin-quote__name">{item.customerName}</span>
                <span className="admin-quote__email">{item.customerEmail}</span>
              </span>
              <span className="admin-quote__project">
                <span>{item.projectTypeLabel}</span>
                <span className="admin-quote__services">{item.services.join(', ')}</span>
              </span>
              <span className="admin-quote__total">
                {item.manualAssessmentRequired
                  ? 'Manual assessment'
                  : item.hasRange
                    ? `${formatKes(item.total)} – ${formatKes(item.totalHigh)}`
                    : formatKes(item.total)}
              </span>
              <span className="admin-quote__status">
                <StatusPill status={item.status} />
                {item.manualReviewRequired ? <span className="admin-quote__flag">Manual review</span> : null}
              </span>
            </button>
          </li>
        ))}
      </ul>

      {data.pages > 1 ? (
        <nav className="admin-pagination" aria-label="Quotation request pages">
          <button
            type="button"
            className="btn btn--ghost btn--small"
            onClick={() => setPage((current) => Math.max(1, current - 1))}
            disabled={page <= 1}
          >
            ← Previous
          </button>
          <span className="admin-muted">
            Page {data.page} of {data.pages}
          </span>
          <button
            type="button"
            className="btn btn--ghost btn--small"
            onClick={() => setPage((current) => Math.min(data.pages, current + 1))}
            disabled={page >= data.pages}
          >
            Next →
          </button>
        </nav>
      ) : null}
    </div>
  )
}

/* ----------------------------------------------------------------------- */
/* Pricing configuration                                                   */
/* ----------------------------------------------------------------------- */

function setDeep(object, path, value) {
  const [head, ...rest] = path
  if (rest.length === 0) return { ...object, [head]: value }
  return { ...object, [head]: setDeep(object[head] ?? {}, rest, value) }
}

function getDeep(object, path) {
  return path.reduce((current, key) => (current == null ? undefined : current[key]), object)
}

const RATE_PATHS = [
  ['services', 'kitchens', 'rates', 'baseCabinetPerLm'],
  ['services', 'kitchens', 'rates', 'wallCabinetPerLm'],
  ['services', 'kitchens', 'rates', 'tallCabinetPerLm'],
  ['services', 'kitchens', 'rates', 'graniteWorktopPerSqm'],
  ['services', 'kitchens', 'rates', 'quartzWorktopPerSqm'],
  ['services', 'kitchens', 'rates', 'drawerUnit'],
  ['services', 'wardrobes', 'rates', 'materialPerSqm', 'melamine'],
  ['services', 'wardrobes', 'rates', 'materialPerSqm', 'paintedMdf'],
  ['services', 'wardrobes', 'rates', 'materialPerSqm', 'texturedPvc'],
  ['services', 'wardrobes', 'rates', 'materialPerSqm', 'veneer'],
  ['services', 'wardrobes', 'rates', 'mirrorDoorPerSqm'],
  ['services', 'cnc', 'rates', 'cuttingPerSheet', 'mdf'],
  ['services', 'cnc', 'rates', 'cuttingPerSheet', 'acp'],
  ['services', 'cnc', 'rates', 'cuttingPerSheet', 'pvcFoam'],
  ['services', 'cnc', 'rates', 'engravingSetup'],
  ['services', 'furniture', 'startingPrices', 'officeDesk'],
  ['services', 'furniture', 'startingPrices', 'tvUnit'],
  ['services', 'furniture', 'startingPrices', 'diningTable6'],
  ['services', 'furniture', 'startingPrices', 'customBedFrame'],
  ['services', 'furniture', 'startingPrices', 'sofaSet'],
  ['services', 'furniture', 'startingPrices', 'storageUnit'],
  ['services', 'fitouts', 'commercialRatesPerSqm', 'essential'],
  ['services', 'fitouts', 'commercialRatesPerSqm', 'standard'],
  ['services', 'fitouts', 'commercialRatesPerSqm', 'premium'],
]

function AdminNumberField({ id, label, value, onChange, suffix = 'KES' }) {
  return (
    <div className="bf-field admin-rate">
      <label className="bf-label" htmlFor={id}>
        {label}
      </label>
      <div className={`bf-inputwrap${suffix ? ' has-unit' : ''}`}>
        <input
          id={id}
          className="bf-input"
          type="text"
          inputMode="decimal"
          value={value ?? ''}
          onChange={(event) => onChange(event.target.value)}
        />
        {suffix ? (
          <span className="bf-unit" aria-hidden="true">
            {suffix}
          </span>
        ) : null}
      </div>
    </div>
  )
}

function PricingView({ onUnauthorized }) {
  const [active, setActive] = useState(null)
  const [versions, setVersions] = useState([])
  const [form, setForm] = useState(null)
  const [version, setVersion] = useState('')
  const [label, setLabel] = useState('')
  const [maxRatePercent, setMaxRatePercent] = useState('10')
  const [vatRatePercent, setVatRatePercent] = useState('16')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [details, setDetails] = useState([])
  const [success, setSuccess] = useState('')
  const [saving, setSaving] = useState(false)

  const applyPricing = useCallback((pricing) => {
    setActive(pricing.active)
    setVersions(pricing.versions || [])
    setForm(structuredClone(pricing.active))
    setMaxRatePercent(String(Math.round((pricing.active.contingency?.maxRate ?? 0.1) * 100)))
    setVatRatePercent(String(Math.round((pricing.active.vat?.rate ?? 0.16) * 100)))
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const pricing = await apiRequest('/admin/pricing')
      applyPricing(pricing)
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized()
        return
      }
      setError(err?.message || 'Could not load pricing configuration.')
    } finally {
      setLoading(false)
    }
  }, [applyPricing, onUnauthorized])

  useEffect(() => {
    load()
  }, [load])

  const setRate = (path, value) => setForm((prev) => setDeep(prev, path, value))

  const save = async (event) => {
    event.preventDefault()
    if (saving || !form) return
    setSaving(true)
    setError('')
    setDetails([])
    setSuccess('')
    try {
      const config = structuredClone(form)
      for (const path of RATE_PATHS) {
        const raw = getDeep(config, path)
        setDeepInPlace(config, path, raw === '' || raw === null || raw === undefined ? 0 : Number(raw))
      }
      config.version = version.trim()
      config.status = 'UNAPPROVED'
      config.provisional = true
      config.currency = 'KES'
      config.contingency = {
        ...config.contingency,
        maxRate: Number(maxRatePercent) / 100,
      }
      config.vat = { ...config.vat, rate: Number(vatRatePercent) / 100 }

      const result = await apiRequest('/admin/pricing', {
        method: 'POST',
        body: { config, label: label.trim() || 'Admin update' },
      })
      setSuccess(`Saved and activated pricing configuration ${result.active.version}. Existing requests keep their original pricing snapshot.`)
      setVersion('')
      setLabel('')
      await load()
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized()
        return
      }
      setError(err?.message || 'Could not save the pricing configuration.')
      if (err instanceof ApiError && Array.isArray(err.details)) setDetails(err.details)
    } finally {
      setSaving(false)
    }
  }

  const activate = async (id, versionName) => {
    setError('')
    setSuccess('')
    try {
      await apiRequest(`/admin/pricing/${id}/activate`, { method: 'POST' })
      setSuccess(`Activated pricing configuration ${versionName} for new estimates and requests.`)
      await load()
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized()
        return
      }
      setError(err?.message || 'Could not activate that pricing version.')
    }
  }

  if (loading && !form) {
    return (
      <div className="admin-panel">
        <p className="admin-muted" role="status">
          Loading pricing configuration…
        </p>
      </div>
    )
  }

  if (!form) {
    return (
      <div className="admin-panel">
        <div className="admin-alert admin-alert--error" role="alert">
          {error || 'Pricing configuration is unavailable.'}
        </div>
      </div>
    )
  }

  return (
    <div className="admin-panel">
      <div className="admin-alert admin-alert--warning">
        <strong>UNAPPROVED provisional rates.</strong> Every rate below is an internal mid-market
        assumption, not a confirmed Renocon price. VAT is disabled by default pending confirmation of
        Renocon’s tax registration and applicable treatment. Changes create a new pricing version;
        historical quotation requests keep their original snapshot.
      </div>

      {success ? (
        <div className="admin-alert admin-alert--success" role="status">
          {success}
        </div>
      ) : null}
      {error ? (
        <div className="admin-alert admin-alert--error" role="alert">
          {error}
        </div>
      ) : null}
      {details.length > 0 ? (
        <div className="admin-alert admin-alert--error" role="alert">
          <ul className="admin-list">
            {details.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <form className="admin-pricing" onSubmit={save} noValidate>
        <section className="admin-card">
          <h2 className="admin-card__title">New version</h2>
          <p className="admin-muted">
            Active version: <strong>{active?.version}</strong> ({active?.status}). Enter a new unique
            version identifier to save changes — this cannot be edited in place so historical
            snapshots stay intact.
          </p>
          <div className="cfg-fields cfg-fields--3">
            <div className="bf-field">
              <label className="bf-label" htmlFor="pricing-version">
                New version identifier
              </label>
              <input
                id="pricing-version"
                className="bf-input"
                type="text"
                value={version}
                onChange={(event) => setVersion(event.target.value)}
                placeholder="e.g. 2026.2-review"
                maxLength={60}
              />
            </div>
            <div className="bf-field">
              <label className="bf-label" htmlFor="pricing-label">
                Change label
              </label>
              <input
                id="pricing-label"
                className="bf-input"
                type="text"
                value={label}
                onChange={(event) => setLabel(event.target.value)}
                placeholder="e.g. Adjusted after supplier review"
                maxLength={160}
              />
            </div>
          </div>
        </section>

        <section className="admin-card">
          <h2 className="admin-card__title">VAT, contingency &amp; services</h2>
          <div className="admin-pricing__toggles">
            <label className="check-row" htmlFor="pricing-vat-enabled">
              <input
                id="pricing-vat-enabled"
                className="check-row__input"
                type="checkbox"
                checked={Boolean(form.vat?.enabled)}
                onChange={(event) => setForm((prev) => setDeep(prev, ['vat', 'enabled'], event.target.checked))}
              />
              <span className="check-row__box" aria-hidden="true">
                ✓
              </span>
              <span className="check-row__body">
                <span className="check-row__label">Apply VAT to estimates</span>
                <span className="check-row__desc">
                  Off by default. Only enable once Renocon’s tax registration and treatment are
                  confirmed.
                </span>
              </span>
            </label>
          </div>
          <div className="cfg-fields cfg-fields--3">
            <AdminNumberField
              id="pricing-vat-rate"
              label="VAT rate"
              value={vatRatePercent}
              onChange={setVatRatePercent}
              suffix="%"
            />
            <AdminNumberField
              id="pricing-contingency"
              label="Maximum contingency (incomplete specifications)"
              value={maxRatePercent}
              onChange={setMaxRatePercent}
              suffix="%"
            />
          </div>
          <div className="bf-field">
            <label className="bf-label" htmlFor="pricing-contingency-note">
              Contingency explanation shown to customers
            </label>
            <textarea
              id="pricing-contingency-note"
              className="bf-input bf-textarea"
              rows={2}
              value={form.contingency?.explanation || ''}
              onChange={(event) => setForm((prev) => setDeep(prev, ['contingency', 'explanation'], event.target.value))}
            />
          </div>
          <p className="cfg-sublabel">Services offered in the Project Builder</p>
          <div className="admin-enable-grid">
            {SERVICE_KEYS.map((key) => (
              <label key={key} className="check-row" htmlFor={`pricing-enable-${key}`}>
                <input
                  id={`pricing-enable-${key}`}
                  className="check-row__input"
                  type="checkbox"
                  checked={form.services?.[key]?.enabled !== false}
                  onChange={(event) =>
                    setForm((prev) => setDeep(prev, ['services', key, 'enabled'], event.target.checked))
                  }
                />
                <span className="check-row__box" aria-hidden="true">
                  ✓
                </span>
                <span className="check-row__body">
                  <span className="check-row__label">{SERVICE_LABELS[key]}</span>
                </span>
              </label>
            ))}
          </div>
        </section>

        <section className="admin-card">
          <h2 className="admin-card__title">Kitchens — provisional rates</h2>
          <div className="admin-rates-grid">
            {[
              ['baseCabinetPerLm', 'Base cabinets / lm'],
              ['wallCabinetPerLm', 'Wall cabinets / lm'],
              ['tallCabinetPerLm', 'Tall cabinets / lm'],
              ['graniteWorktopPerSqm', 'Granite worktop / m²'],
              ['quartzWorktopPerSqm', 'Quartz worktop / m²'],
              ['drawerUnit', 'Standard drawer unit'],
            ].map(([key, text]) => (
              <AdminNumberField
                key={key}
                id={`rate-kitchen-${key}`}
                label={text}
                value={getDeep(form, ['services', 'kitchens', 'rates', key])}
                onChange={(value) => setRate(['services', 'kitchens', 'rates', key], value)}
              />
            ))}
          </div>
        </section>

        <section className="admin-card">
          <h2 className="admin-card__title">Wardrobes — provisional rates</h2>
          <div className="admin-rates-grid">
            {[
              ['materialPerSqm', 'melamine', 'Melamine / m²'],
              ['materialPerSqm', 'paintedMdf', 'Painted MDF / m²'],
              ['materialPerSqm', 'texturedPvc', 'Textured / PVC / m²'],
              ['materialPerSqm', 'veneer', 'Veneer / m²'],
            ].map(([group, key, text]) => (
              <AdminNumberField
                key={key}
                id={`rate-wardrobe-${key}`}
                label={text}
                value={getDeep(form, ['services', 'wardrobes', 'rates', group, key])}
                onChange={(value) => setRate(['services', 'wardrobes', 'rates', group, key], value)}
              />
            ))}
            <AdminNumberField
              id="rate-wardrobe-mirror"
              label="Mirror doors / m² (additional)"
              value={getDeep(form, ['services', 'wardrobes', 'rates', 'mirrorDoorPerSqm'])}
              onChange={(value) => setRate(['services', 'wardrobes', 'rates', 'mirrorDoorPerSqm'], value)}
            />
          </div>
        </section>

        <section className="admin-card">
          <h2 className="admin-card__title">CNC services — provisional rates</h2>
          <div className="admin-rates-grid">
            {[
              ['cuttingPerSheet', 'mdf', 'MDF cutting / sheet'],
              ['cuttingPerSheet', 'acp', 'ACP cutting / sheet'],
              ['cuttingPerSheet', 'pvcFoam', 'PVC foam cutting / sheet'],
            ].map(([group, key, text]) => (
              <AdminNumberField
                key={key}
                id={`rate-cnc-${key}`}
                label={text}
                value={getDeep(form, ['services', 'cnc', 'rates', group, key])}
                onChange={(value) => setRate(['services', 'cnc', 'rates', group, key], value)}
              />
            ))}
            <AdminNumberField
              id="rate-cnc-engraving"
              label="Engraving setup"
              value={getDeep(form, ['services', 'cnc', 'rates', 'engravingSetup'])}
              onChange={(value) => setRate(['services', 'cnc', 'rates', 'engravingSetup'], value)}
            />
          </div>
          <p className="admin-fineprint">
            Complex 3D carving and custom work are always referred for manual quotation.
          </p>
        </section>

        <section className="admin-card">
          <h2 className="admin-card__title">Furniture — indicative starting prices</h2>
          <div className="admin-rates-grid">
            {[
              ['officeDesk', 'Office desk'],
              ['tvUnit', 'TV unit'],
              ['diningTable6', 'Dining table, 6-seater'],
              ['customBedFrame', 'Custom bed frame'],
              ['sofaSet', 'Sofa set'],
              ['storageUnit', 'Storage unit'],
            ].map(([key, text]) => (
              <AdminNumberField
                key={key}
                id={`rate-furniture-${key}`}
                label={text}
                value={getDeep(form, ['services', 'furniture', 'startingPrices', key])}
                onChange={(value) => setRate(['services', 'furniture', 'startingPrices', key], value)}
              />
            ))}
          </div>
          <p className="admin-fineprint">
            Starting prices only. No material, dimension or complexity multipliers are applied.
          </p>
        </section>

        <section className="admin-card">
          <h2 className="admin-card__title">Commercial fit-outs — provisional rates</h2>
          <div className="admin-rates-grid">
            {[
              ['essential', 'Essential / m²'],
              ['standard', 'Standard / m²'],
              ['premium', 'Premium / m²'],
            ].map(([key, text]) => (
              <AdminNumberField
                key={key}
                id={`rate-fitout-${key}`}
                label={text}
                value={getDeep(form, ['services', 'fitouts', 'commercialRatesPerSqm', key])}
                onChange={(value) => setRate(['services', 'fitouts', 'commercialRatesPerSqm', key], value)}
              />
            ))}
          </div>
          <p className="admin-fineprint">
            Commercial rates are never applied to residential fit-outs. No residential rates are
            configured — residential fit-outs require a separate pricing model and are currently
            referred for manual assessment.
          </p>
        </section>

        <div className="admin-pricing__actions">
          <button type="submit" className="btn btn--primary btn--large" disabled={saving}>
            {saving ? 'Saving version…' : 'Save as new pricing version'}
          </button>
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => active && applyPricing({ active, versions })}
            disabled={saving}
          >
            Discard unsaved changes
          </button>
        </div>
      </form>

      <section className="admin-card">
        <h2 className="admin-card__title">Pricing versions</h2>
        {versions.length === 0 ? (
          <p className="admin-muted">No pricing versions recorded.</p>
        ) : (
          <ul className="admin-versions">
            {versions.map((item) => (
              <li key={item.id} className={item.isActive ? 'is-active' : ''}>
                <span className="admin-versions__main">
                  <span className="admin-versions__version">{item.version}</span>
                  <span className="admin-muted">
                    {item.label || '—'} · {item.status} · {formatDate(item.createdAt)}
                    {item.createdBy ? ` · ${item.createdBy}` : ''}
                  </span>
                </span>
                {item.isActive ? (
                  <span className="pill pill--active">Active</span>
                ) : (
                  <button
                    type="button"
                    className="btn btn--ghost btn--small"
                    onClick={() => activate(item.id, item.version)}
                  >
                    Activate
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

function setDeepInPlace(object, path, value) {
  let current = object
  for (let index = 0; index < path.length - 1; index += 1) {
    current = current[path[index]]
  }
  current[path[path.length - 1]] = value
}

/* ----------------------------------------------------------------------- */
/* Admin shell                                                             */
/* ----------------------------------------------------------------------- */

function AdminDashboard({ admin, onSignedOut }) {
  const [tab, setTab] = useState('quotes')

  const onUnauthorized = useCallback(() => {
    onSignedOut()
  }, [onSignedOut])

  const logout = async () => {
    try {
      await apiRequest('/admin/logout', { method: 'POST' })
    } catch {
      // Sign out locally even if the request fails.
    }
    onSignedOut()
  }

  return (
    <div className="admin">
      <header className="admin__top">
        <a className="admin__brand" href={HOME_PATH} aria-label="Renocon Ltd — home">
          <BrandMark />
        </a>
        <p className="admin__title">Quotation dashboard</p>
        <div className="admin__account">
          <span className="admin__who">
            {admin.name || 'Administrator'}
            <span className="admin__email">{admin.email}</span>
          </span>
          <a className="admin__link" href={HOME_PATH}>
            View site
          </a>
          <button type="button" className="admin__link admin__logout" onClick={logout}>
            Sign out
          </button>
        </div>
      </header>

      <div className="admin__tabs" role="tablist" aria-label="Dashboard sections">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'quotes'}
          className={`admin__tab${tab === 'quotes' ? ' is-active' : ''}`}
          onClick={() => setTab('quotes')}
        >
          Quotation requests
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'pricing'}
          className={`admin__tab${tab === 'pricing' ? ' is-active' : ''}`}
          onClick={() => setTab('pricing')}
        >
          Pricing configuration
        </button>
      </div>

      <main className="admin__main">
        {tab === 'quotes' ? (
          <RequestsView onUnauthorized={onUnauthorized} />
        ) : (
          <PricingView onUnauthorized={onUnauthorized} />
        )}
      </main>
    </div>
  )
}

export default function AdminPage() {
  const [authState, setAuthState] = useState('checking')
  const [admin, setAdmin] = useState(null)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    apiRequest('/admin/me')
      .then((data) => {
        if (!mountedRef.current) return
        setAdmin(data.admin)
        setAuthState('authed')
      })
      .catch(() => {
        if (!mountedRef.current) return
        setAuthState('anon')
      })
    return () => {
      mountedRef.current = false
    }
  }, [])

  if (authState === 'checking') {
    return (
      <div className="admin admin--checking">
        <p className="admin-muted" role="status">
          Checking admin session…
        </p>
      </div>
    )
  }

  if (authState !== 'authed') {
    return (
      <div className="admin admin--login">
        <AdminLogin
          onSuccess={(adminUser) => {
            setAdmin(adminUser)
            setAuthState('authed')
          }}
        />
      </div>
    )
  }

  return (
    <AdminDashboard
      admin={admin}
      onSignedOut={() => {
        setAdmin(null)
        setAuthState('anon')
      }}
    />
  )
}
