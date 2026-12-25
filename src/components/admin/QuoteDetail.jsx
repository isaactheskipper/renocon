import { useCallback, useEffect, useState } from 'react'
import { ApiError } from '../../lib/builderApi'
import { adminRequest } from '../../lib/adminApi'
import { QUOTATION_STATUSES } from '../../../shared/builder-schema.js'
import { formatKes } from '../../../shared/pricing-engine.js'
import { formatRange } from '../builder/EstimateBreakdown'
import Icon from './icons.jsx'
import { Alert, Spinner, StatusPill } from './ui.jsx'
import { formatBytes, formatDateTime } from './format.js'

function DetailField({ label, children }) {
  return (
    <div className="adm-dl__row">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}

export default function QuoteDetail({ id, onBack, onChanged, onUnauthorized, canManage }) {
  const [request, setRequest] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState('')
  const [downloadingAttachment, setDownloadingAttachment] = useState(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const data = await adminRequest(`/quotes/${id}`)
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

  const downloadAttachment = async (file) => {
    const popup = window.open('about:blank', '_blank')
    if (!popup) {
      setError('Allow pop-ups to open secure attachment downloads.')
      return
    }

    setDownloadingAttachment(file.id)
    setError('')
    try {
      const result = await adminRequest(`/attachments/${file.id}`)
      popup.location.href = result.url
    } catch (err) {
      popup.close()
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized()
        return
      }
      setError(err?.message || 'Could not prepare this secure download.')
    } finally {
      setDownloadingAttachment(null)
    }
  }

  const saveStatus = async (event) => {
    event.preventDefault()
    if (saving || !canManage) return
    setSaving(true)
    setError('')
    setSaved('')
    try {
      await adminRequest(`/quotes/${id}/status`, {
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

  const backButton = (
    <button type="button" className="adm-btn adm-btn--quiet adm-btn--sm adm-detail__back" onClick={onBack}>
      <Icon name="arrowLeft" size={15} />
      Back to enquiries
    </button>
  )

  if (loading && !request) {
    return (
      <div className="adm-detail">
        {backButton}
        <div className="adm-card adm-detail__state" role="status">
          <Spinner size={20} />
          <p>Loading quotation request…</p>
        </div>
      </div>
    )
  }

  if (error && !request) {
    return (
      <div className="adm-detail">
        {backButton}
        <Alert tone="error">
          <p>{error}</p>
        </Alert>
        <div className="adm-panel__actionrow">
          <button type="button" className="adm-btn adm-btn--primary" onClick={load} disabled={loading}>
            <Icon name="refresh" size={15} />
            Try again
          </button>
        </div>
      </div>
    )
  }

  if (!request) return null
  const { estimate } = request

  return (
    <div className="adm-detail">
      {backButton}

      <header className="adm-detail__head">
        <div>
          <p className="adm-eyebrow">Quotation request</p>
          <h1 className="adm-detail__ref">{request.reference}</h1>
          <p className="adm-detail__meta">
            Received {formatDateTime(request.createdAt)}
            <span aria-hidden="true"> · </span>
            Last updated {formatDateTime(request.updatedAt)}
          </p>
        </div>
        <div className="adm-detail__badges">
          <StatusPill status={request.status} />
          {request.manualReviewReasons?.length > 0 ? (
            <span className="adm-flag">Manual review</span>
          ) : null}
        </div>
      </header>

      {saved ? <Alert tone="success">{saved}</Alert> : null}
      {error ? <Alert tone="error">{error}</Alert> : null}

      <div className="adm-detail__grid">
        <div className="adm-detail__main">
          <section className="adm-card" aria-labelledby="adm-status-title">
            <div className="adm-card__head">
              <div>
                <h2 className="adm-card__title" id="adm-status-title">
                  {canManage ? 'Update status' : 'Quotation status'}
                </h2>
                <p className="adm-card__hint">
                  {canManage
                    ? 'Changes are applied immediately and recorded in the status history.'
                    : 'Read-only access. Contact an administrator to change quotation status.'}
                </p>
              </div>
            </div>

            {canManage ? (
              <form className="adm-statusform" onSubmit={saveStatus}>
                <div className="adm-field">
                  <label className="adm-label" htmlFor="admin-status-select">
                    Status
                  </label>
                  <div className="adm-selectwrap">
                    <select
                      id="admin-status-select"
                      className="adm-input adm-select"
                      value={status}
                      onChange={(event) => setStatus(event.target.value)}
                    >
                      {QUOTATION_STATUSES.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                    <Icon name="chevronDown" size={15} />
                  </div>
                </div>
                <div className="adm-field adm-statusform__note">
                  <label className="adm-label" htmlFor="admin-status-note">
                    Internal note (optional)
                  </label>
                  <input
                    id="admin-status-note"
                    className="adm-input"
                    type="text"
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    placeholder="e.g. Site visit booked for Tuesday"
                    maxLength={1000}
                  />
                </div>
                <button type="submit" className="adm-btn adm-btn--primary" disabled={saving}>
                  {saving ? 'Updating…' : 'Update status'}
                </button>
              </form>
            ) : (
              <div className="adm-readonly-status">
                <StatusPill status={request.status} />
                <p>Only administrators can update quotation statuses or add internal notes.</p>
              </div>
            )}
          </section>

          <section className="adm-card" aria-labelledby="adm-estimate-title">
            <div className="adm-card__head">
              <div>
                <h2 className="adm-card__title" id="adm-estimate-title">Estimate &amp; pricing snapshot</h2>
                <p className="adm-card__hint">
                  Pricing configuration {request.pricingVersion}{' '}
                  {request.pricingSnapshot?.status === 'APPROVED' ? '(APPROVED)' : '(UNAPPROVED)'} · snapshot
                  preserved with this request
                </p>
              </div>
            </div>

            {estimate ? (
              <div className="adm-estimate">
                {estimate.manualAssessmentRequired ? (
                  <Alert tone="warning">
                    Manual assessment required: no automatic total was produced. Review the service
                    specifications below and prepare a formal quotation.
                  </Alert>
                ) : (
                  <dl className="adm-estimate__rows">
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
                    <div className="adm-estimate__total">
                      <dt>Indicative total</dt>
                      <dd>
                        {estimate.hasRange
                          ? `${formatKes(estimate.total)} – ${formatKes(estimate.totalHigh)}`
                          : formatKes(estimate.total)}
                      </dd>
                    </div>
                  </dl>
                )}

                {estimate.contingency?.applied && estimate.contingency?.explanation ? (
                  <p className="adm-note">{estimate.contingency.explanation}</p>
                ) : null}
                {estimate.vat?.treatment ? <p className="adm-note">{estimate.vat.treatment}</p> : null}

                {request.manualReviewReasons?.length > 0 ? (
                  <div className="adm-flags">
                    <p className="adm-list-title">Items requiring manual review</p>
                    <ul className="adm-list">
                      {request.manualReviewReasons.map((reason) => (
                        <li key={reason}>{reason}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            ) : (
              <p className="adm-note">No estimate snapshot found.</p>
            )}
          </section>

          <section className="adm-card" aria-labelledby="adm-services-title">
            <div className="adm-card__head">
              <div>
                <h2 className="adm-card__title" id="adm-services-title">Services &amp; specifications</h2>
                <p className="adm-card__hint">
                  {request.services.length === 0
                    ? 'No services recorded for this request.'
                    : 'What the customer configured in the Project Builder and how it was priced.'}
                </p>
              </div>
            </div>

            {request.services.map((service) => (
              <div className="adm-service" key={service.key}>
                <div className="adm-service__head">
                  <h3>{service.label}</h3>
                  <span className="adm-service__amount">
                    {service.lineItems.length > 0
                      ? formatRange(service.subtotal, service.subtotalHigh)
                      : 'Manual quotation'}
                  </span>
                </div>
                <dl className="adm-specs">
                  {service.specifications.map((row) => (
                    <div key={row.label}>
                      <dt>{row.label}</dt>
                      <dd>{row.value}</dd>
                    </div>
                  ))}
                </dl>
                {service.lineItems.length > 0 ? (
                  <div className="adm-tablewrap">
                    <table className="adm-table">
                      <thead>
                        <tr>
                          <th scope="col">Component</th>
                          <th scope="col">Qty</th>
                          <th scope="col">Unit rate</th>
                          <th scope="col" className="adm-table__amount">Line total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {service.lineItems.map((item) => (
                          <tr key={item.key}>
                            <td>
                              <span className="adm-table__label">{item.label}</span>
                              {item.detail ? <span className="adm-table__detail">{item.detail}</span> : null}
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
                            <td data-label="Line total" className="adm-table__amount">
                              {formatRange(item.amount, item.amountHigh)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : null}
                {service.unquotedItems.length > 0 ? (
                  <div className="adm-flags">
                    <p className="adm-list-title">For manual quotation</p>
                    <ul className="adm-list">
                      {service.unquotedItems.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            ))}
          </section>

          <section className="adm-card" aria-labelledby="adm-attachments-title">
            <div className="adm-card__head">
              <div>
                <h2 className="adm-card__title" id="adm-attachments-title">
                  Attachments
                  <span className="adm-count">{request.attachments.length}</span>
                </h2>
                <p className="adm-card__hint">
                  Files are stored privately and served only through the authenticated admin endpoint.
                </p>
              </div>
            </div>

            {request.attachments.length === 0 ? (
              <p className="adm-note">No files were uploaded with this request.</p>
            ) : (
              <ul className="adm-files">
                {request.attachments.map((file) => (
                  <li key={file.id}>
                    <span className={`adm-filebadge adm-filebadge--${file.kind}`}>
                      {file.kind === 'pdf' ? 'PDF' : 'IMG'}
                    </span>
                    <span className="adm-files__info">
                      <span className="adm-files__name">{file.originalName}</span>
                      <span className="adm-files__meta">
                        {formatBytes(file.sizeBytes)} · uploaded {formatDateTime(file.createdAt)}
                      </span>
                    </span>
                    <button
                      type="button"
                      className="adm-btn adm-btn--ghost adm-btn--sm"
                      onClick={() => downloadAttachment(file)}
                      disabled={downloadingAttachment === file.id}
                    >
                      <Icon name="download" size={14} />
                      {downloadingAttachment === file.id ? 'Preparing…' : 'Secure download'}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside className="adm-detail__side">
          <section className="adm-card" aria-labelledby="adm-customer-title">
            <div className="adm-card__head">
              <h2 className="adm-card__title" id="adm-customer-title">Customer</h2>
            </div>
            <dl className="adm-dl">
              <DetailField label="Full name">{request.customer.fullName || 'Not provided'}</DetailField>
              <DetailField label="Email">
                {request.customer.email ? (
                  <a href={`mailto:${request.customer.email}`}>{request.customer.email}</a>
                ) : (
                  'Not provided'
                )}
              </DetailField>
              <DetailField label="Phone">
                {request.customer.phone ? (
                  <a href={`tel:${request.customer.phone}`}>{request.customer.phone}</a>
                ) : (
                  'Not provided'
                )}
              </DetailField>
              <DetailField label="Company">{request.customer.company || 'Not provided'}</DetailField>
            </dl>
          </section>

          <section className="adm-card" aria-labelledby="adm-project-title">
            <div className="adm-card__head">
              <h2 className="adm-card__title" id="adm-project-title">Project</h2>
            </div>
            <dl className="adm-dl">
              <DetailField label="Project type">{request.projectTypeLabel}</DetailField>
              <DetailField label="Location">{request.details.location || 'Not provided'}</DetailField>
              <DetailField label="Address or area">{request.details.address || 'Not provided'}</DetailField>
              <DetailField label="Budget range">{request.details.budget || 'Not provided'}</DetailField>
              <DetailField label="Project notes">{request.details.notes || 'None'}</DetailField>
            </dl>
          </section>

          <section className="adm-card" aria-labelledby="adm-history-title">
            <div className="adm-card__head">
              <h2 className="adm-card__title" id="adm-history-title">History &amp; notifications</h2>
            </div>

            <p className="adm-list-title">Status history</p>
            {request.history.length === 0 ? (
              <p className="adm-note">No status changes recorded yet.</p>
            ) : (
              <ol className="adm-history">
                {request.history.map((entry, index) => (
                  <li key={`${entry.created_at}-${index}`}>
                    <span className="adm-history__dot" aria-hidden="true" />
                    <div>
                      <span className="adm-history__status">{entry.status}</span>
                      <span className="adm-history__meta">
                        {formatDateTime(entry.created_at)} · {entry.changed_by || 'system'}
                      </span>
                      {entry.note ? <span className="adm-history__note">{entry.note}</span> : null}
                    </div>
                  </li>
                ))}
              </ol>
            )}

            <p className="adm-list-title adm-list-title--spaced">Email notifications</p>
            {request.notifications.length === 0 ? (
              <p className="adm-note">No email attempts recorded.</p>
            ) : (
              <ul className="adm-history adm-history--plain">
                {request.notifications.map((entry, index) => (
                  <li key={`${entry.created_at}-${index}`}>
                    <span className={`adm-emailstatus adm-emailstatus--${entry.status}`}>
                      {entry.kind === 'internal' ? 'Internal' : 'Customer ack'} · {entry.status}
                    </span>
                    <span className="adm-history__meta">
                      {entry.recipient}
                      {entry.error ? ` · ${entry.error}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </div>
  )
}
