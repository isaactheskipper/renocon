import { useEffect, useState } from 'react'
import { BUILDER_PATH, HOME_PATH, contact } from '../data/content'
import { fetchConfirmation, readConfirmation } from '../lib/builderApi'
import { formatEstimateTotal, formatKes } from '../../shared/pricing-engine.js'
import EstimateBreakdown from '../components/builder/EstimateBreakdown'

function formatSubmitted(value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString('en-KE', { dateStyle: 'long', timeStyle: 'short' })
}

export default function QuotePage({ reference, onRoute }) {
  const [status, setStatus] = useState('loading')
  const [confirmation, setConfirmation] = useState(null)

  useEffect(() => {
    let alive = true
    if (!reference) {
      setStatus('notfound')
      return () => {
        alive = false
      }
    }
    const stored = readConfirmation(reference)
    if (stored && stored.reference === reference) {
      setConfirmation(stored)
      setStatus('ready')
      return () => {
        alive = false
      }
    }
    setStatus('loading')
    fetchConfirmation(reference)
      .then((data) => {
        if (!alive) return
        setConfirmation(data)
        setStatus('ready')
      })
      .catch(() => {
        if (!alive) return
        setStatus('notfound')
      })
    return () => {
      alive = false
    }
  }, [reference])

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [reference])

  const estimateView = confirmation?.estimate
    ? {
        total: confirmation.estimate.total,
        totalHigh: confirmation.estimate.totalHigh,
        hasRange: Boolean(confirmation.estimate.hasRange),
        manualAssessmentRequired: Boolean(confirmation.estimate.manualAssessmentRequired),
      }
    : null

  return (
    <div className="quote-page">
      <header className="builder__top">
        <a className="builder__brand" href={HOME_PATH} aria-label="Renocon Ltd — home">
          <span className="brand-wordmark" aria-hidden="true">
            <span className="brand-wordmark__name">Renocon</span>
            <span className="brand-wordmark__sub">Interiors &amp; Joinery</span>
          </span>
        </a>
        <p className="builder__top-title">Project Builder</p>
        <a className="builder__exit" href={HOME_PATH}>
          <span aria-hidden="true">←</span> Back to website
        </a>
      </header>

      <main className="quote-main" id="quote-main">
        {status === 'loading' ? (
          <div className="quote-state" role="status">
            <span className="btn__spinner btn__spinner--dark" aria-hidden="true" />
            <p>Loading your quotation request…</p>
          </div>
        ) : null}

        {status === 'notfound' ? (
          <div className="quote-state">
            <p className="eyebrow">
              <span className="eyebrow__mark" aria-hidden="true" />
              Quotation request
            </p>
            <h1 className="quote-title">We couldn’t find that quotation request.</h1>
            <p className="quote-lede">
              {reference
                ? `No request was found for reference “${reference}”. Check the reference in your acknowledgement email, or start a new Project Builder request.`
                : 'No quotation reference was provided. Start a new Project Builder request to receive one.'}
            </p>
            <div className="quote-actions">
              <a className="btn btn--primary" href={BUILDER_PATH}>
                Open the Project Builder
              </a>
              <a className="btn btn--ghost" href={HOME_PATH}>
                Back to the website
              </a>
            </div>
          </div>
        ) : null}

        {status === 'ready' && confirmation ? (
          <>
            <p className="eyebrow">
              <span className="eyebrow__mark" aria-hidden="true" />
              Project Builder
            </p>
            <h1 className="quote-title">Your quotation request has been received.</h1>
            <p className="quote-lede">
              Thank you{confirmation.customerName ? `, ${confirmation.customerName.split(' ')[0]}` : ''}.
              Your request is now with the Renocon team. Keep the reference below for any follow-up.
            </p>

            <div className="quote-ref-block">
              <p className="quote-ref-label">Reference number</p>
              <p className="quote-ref-value">{confirmation.reference}</p>
              <p className="quote-ref-date">Submitted {formatSubmitted(confirmation.createdAt)}</p>
            </div>

            <div className="quote-grid">
              <section className="quote-card" aria-labelledby="quote-summary-title">
                <h2 className="quote-card__title" id="quote-summary-title">
                  Request summary
                </h2>
                <dl className="quote-summary">
                  <div>
                    <dt>Project type</dt>
                    <dd>
                      {confirmation.projectTypeLabel ||
                        (confirmation.projectType === 'commercial' ? 'Commercial' : 'Residential')}
                    </dd>
                  </div>
                  <div>
                    <dt>Services</dt>
                    <dd>
                      {(confirmation.services || []).map((service) => service.label).join(', ') || '—'}
                    </dd>
                  </div>
                  {confirmation.location ? (
                    <div>
                      <dt>Location</dt>
                      <dd>{confirmation.location}</dd>
                    </div>
                  ) : null}
                  <div>
                    <dt>Status</dt>
                    <dd>Received — awaiting review</dd>
                  </div>
                </dl>
              </section>

              <section className="quote-card quote-card--estimate" aria-labelledby="quote-estimate-title">
                <h2 className="quote-card__title" id="quote-estimate-title">
                  Your indicative estimate
                </h2>
                {estimateView ? (
                  <>
                    <p className="quote-total">{formatEstimateTotal(estimateView)}</p>
                    {confirmation.estimate.hasRange && !confirmation.estimate.manualAssessmentRequired ? (
                      <p className="quote-total-note">
                        Range from {formatKes(confirmation.estimate.total)} to{' '}
                        {formatKes(confirmation.estimate.totalHigh)} — confirmed after assessment.
                      </p>
                    ) : null}
                    {confirmation.estimate.manualAssessmentRequired ? (
                      <p className="quote-total-note">
                        Your specifications need a manual assessment before an indicative figure can
                        be provided.
                      </p>
                    ) : null}
                    <p className="quote-disclaimer">
                      This is an indicative estimate only, not a confirmed quotation. Final pricing is
                      subject to Renocon’s assessment and confirmation of specifications, materials and
                      measurements.
                    </p>
                    {confirmation.estimate.pricingVersion ? (
                      <p className="quote-version">
                        Pricing configuration {confirmation.estimate.pricingVersion} (UNAPPROVED
                        provisional rates)
                      </p>
                    ) : null}
                  </>
                ) : (
                  <p>Your indicative estimate has been recorded with your request.</p>
                )}
              </section>
            </div>

            <section className="quote-next" aria-labelledby="quote-next-title">
              <h2 className="quote-next__title" id="quote-next-title">
                What happens next
              </h2>
              <ol className="quote-next__steps">
                <li>
                  <span className="quote-next__num">01</span>
                  <div>
                    <h3>Review</h3>
                    <p>Our team reviews your specifications, measurements and uploaded files.</p>
                  </div>
                </li>
                <li>
                  <span className="quote-next__num">02</span>
                  <div>
                    <h3>Confirm</h3>
                    <p>
                      If anything needs confirming, we will contact you using the details you
                      provided.
                    </p>
                  </div>
                </li>
                <li>
                  <span className="quote-next__num">03</span>
                  <div>
                    <h3>Formal quotation</h3>
                    <p>
                      We prepare and send your formal quotation. The indicative estimate shown here is
                      not a confirmed quotation.
                    </p>
                  </div>
                </li>
              </ol>
            </section>

            <div className="quote-actions">
              <a className="btn btn--primary" href={HOME_PATH}>
                Back to the website
              </a>
              <a className="btn btn--ghost" href={BUILDER_PATH}>
                Start another project
              </a>
            </div>

            <p className="quote-contact">
              Questions about this request? Email{' '}
              <a href={`mailto:${contact.email}`}>{contact.email}</a> or call{' '}
              <a href={contact.phones[0].href}>{contact.phones[0].display}</a> and quote reference{' '}
              <strong>{confirmation.reference}</strong>.
            </p>
          </>
        ) : null}
      </main>
    </div>
  )
}
