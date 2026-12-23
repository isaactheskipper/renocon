import { SERVICE_LABELS } from '../../../shared/builder-schema.js'
import { describeProjectType, describeService } from '../../../shared/builder-summary.js'
import EstimateBreakdown, { formatRange } from './EstimateBreakdown'
import { formatFileSize } from '../../data/builder'

function EditButton({ step, onEdit, label }) {
  return (
    <button type="button" className="text-btn review__edit" onClick={() => onEdit(step)}>
      Edit<span className="sr-only"> {label}</span>
    </button>
  )
}

function LineItemsTable({ items }) {
  if (!items || items.length === 0) return null
  return (
    <div className="review-table-wrap">
      <table className="review-table">
        <thead>
          <tr>
            <th scope="col">Component</th>
            <th scope="col">Quantity</th>
            <th scope="col">Unit rate</th>
            <th scope="col">Line total</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.key}>
              <td>
                <span className="review-table__label">{item.label}</span>
                {item.detail ? <span className="review-table__detail">{item.detail}</span> : null}
                {item.note ? <span className="review-table__detail">{item.note}</span> : null}
              </td>
              <td data-label="Quantity">
                {item.quantity !== undefined && item.quantity !== null
                  ? `${item.quantity}${item.unit ? ` ${item.unit}` : ''}`
                  : '—'}
              </td>
              <td data-label="Unit rate">
                {item.unitRate !== undefined && item.unitRate !== null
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
  )
}

export default function StepReview({
  state,
  estimate,
  attachments,
  onEdit,
  onSubmit,
  submitting,
  submitError,
  submitFieldErrors,
  uploadsPending,
  errorRef,
}) {
  const { projectType, services, configs, details, customer } = state

  return (
    <div className="step review" key="step-5">
      <p className="step__intro">
        Review every detail below. Use Edit to change any step — nothing is submitted until you press
        “Request Formal Quotation”.
      </p>

      <section className="review__block" aria-labelledby="review-project-title">
        <div className="review__block-head">
          <h2 className="review__block-title" id="review-project-title">
            Project
          </h2>
          <EditButton step={1} onEdit={onEdit} label="project type" />
        </div>
        <div className="review__cols">
          <div>
            <p className="review__label">Project type</p>
            <p className="review__value">{describeProjectType(projectType)}</p>
          </div>
          <div>
            <p className="review__label">Location</p>
            <p className="review__value">{details.location}</p>
          </div>
          <div>
            <p className="review__label">Address or area</p>
            <p className="review__value">{details.address}</p>
          </div>
          <div>
            <p className="review__label">Budget range</p>
            <p className="review__value">{details.budget || 'Not provided'}</p>
          </div>
          {details.notes ? (
            <div className="review__cols-full">
              <p className="review__label">Project notes</p>
              <p className="review__value review__value--notes">{details.notes}</p>
            </div>
          ) : null}
        </div>
      </section>

      <section className="review__block" aria-labelledby="review-services-title">
        <div className="review__block-head">
          <h2 className="review__block-title" id="review-services-title">
            Services &amp; specifications
          </h2>
          <div className="review__block-actions">
            <button type="button" className="text-btn" onClick={() => onEdit(2)}>
              Edit services
            </button>
            <button type="button" className="text-btn" onClick={() => onEdit(3)}>
              Edit specifications
            </button>
          </div>
        </div>

        {services.map((key) => {
          const result = estimate?.services?.find((item) => item.key === key)
          const rows = describeService(key, configs[key])
          return (
            <div className="review__service" key={key}>
              <div className="review__service-head">
                <h3 className="review__service-title">{SERVICE_LABELS[key]}</h3>
                <span className="review__service-amount">
                  {result && result.lineItems.length > 0
                    ? formatRange(result.subtotal, result.subtotalHigh)
                    : 'Manual quotation'}
                </span>
              </div>

              <dl className="review__specs">
                {rows.map((row) => (
                  <div key={row.label}>
                    <dt>{row.label}</dt>
                    <dd>{row.value}</dd>
                  </div>
                ))}
              </dl>

              <LineItemsTable items={result?.lineItems} />

              {result?.unquotedItems?.length > 0 ? (
                <div className="review__flags">
                  <p className="review__flags-title">For manual quotation</p>
                  <ul>
                    {result.unquotedItems.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {result?.incompleteReasons?.length > 0 ? (
                <div className="review__flags review__flags--soft">
                  <p className="review__flags-title">To be confirmed at assessment</p>
                  <ul>
                    {result.incompleteReasons.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          )
        })}
      </section>

      <section className="review__block" aria-labelledby="review-files-title">
        <div className="review__block-head">
          <h2 className="review__block-title" id="review-files-title">
            Uploaded files
          </h2>
          <EditButton step={4} onEdit={onEdit} label="project details and files" />
        </div>
        {uploadsPending ? (
          <p className="step__alert" role="status">
            Uploads are still in progress. Wait for them to finish before submitting.
          </p>
        ) : null}
        {attachments.length === 0 ? (
          <p className="review__value review__value--muted">
            No files uploaded. You can add photographs or PDF drawings if you have them.
          </p>
        ) : (
          <ul className="review__files">
            {attachments.map((file) => (
              <li key={file.uid}>
                <span className="uploader__filebadge uploader__filebadge--pdf" aria-hidden="true">
                  {file.kind === 'pdf' ? 'PDF' : 'IMG'}
                </span>
                <span className="review__file-text">
                  <span className="review__file-name">{file.name}</span>
                  <span className="review__file-meta">
                    {file.kind === 'pdf' ? 'PDF drawing' : 'Image'} · {formatFileSize(file.size)} ·{' '}
                    {file.status === 'done' ? 'Uploaded securely' : file.status === 'uploading' ? 'Uploading…' : 'Failed'}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="review__block" aria-labelledby="review-contact-title">
        <div className="review__block-head">
          <h2 className="review__block-title" id="review-contact-title">
            Your details
          </h2>
          <EditButton step={4} onEdit={onEdit} label="contact details" />
        </div>
        <div className="review__cols">
          <div>
            <p className="review__label">Full name</p>
            <p className="review__value">{customer.name}</p>
          </div>
          <div>
            <p className="review__label">Email</p>
            <p className="review__value">{customer.email}</p>
          </div>
          <div>
            <p className="review__label">Phone</p>
            <p className="review__value">{customer.phone}</p>
          </div>
          <div>
            <p className="review__label">Company</p>
            <p className="review__value">{customer.company || 'Not provided'}</p>
          </div>
        </div>
      </section>

      <section className="review__block review__estimate" aria-labelledby="review-estimate-title">
        <div className="review__block-head">
          <h2 className="review__block-title" id="review-estimate-title">
            Indicative estimate
          </h2>
          <span className="pill pill--provisional">
            {estimate?.pricingStatus === 'APPROVED' ? 'APPROVED' : 'UNAPPROVED'} pricing
          </span>
        </div>
        <EstimateBreakdown estimate={estimate} />
      </section>

      <div className="review__submit">
        <p className="review__disclaimer">
          <strong>This is an indicative estimate, not a confirmed quotation.</strong> Submitting this
          request does not place an order or lock in pricing. Renocon will review your
          specifications, measurements and files, then send a formal quotation.
        </p>

        {submitError ? (
          <div className="review__error" role="alert" ref={errorRef} tabIndex={-1}>
            <p>{submitError}</p>
            {submitFieldErrors && Object.keys(submitFieldErrors).length > 0 ? (
              <p className="review__error-hint">
                Your details are still here. Return to the highlighted step to correct the issue, then
                submit again.
              </p>
            ) : (
              <p className="review__error-hint">
                Your project details have been kept so you can retry without re-entering anything.
              </p>
            )}
          </div>
        ) : null}

        <button
          type="button"
          className="btn btn--primary btn--large review__submit-btn"
          onClick={onSubmit}
          disabled={submitting || uploadsPending}
        >
          {submitting ? (
            <>
              <span className="btn__spinner" aria-hidden="true" />
              Submitting request…
            </>
          ) : (
            'Request Formal Quotation'
          )}
        </button>
        <p className="review__submit-note">
          You will receive a unique reference number and an acknowledgement by email.
        </p>
      </div>
    </div>
  )
}
