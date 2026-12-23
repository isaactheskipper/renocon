import { formatEstimateTotal, formatKes } from '../../../shared/pricing-engine.js'

export function formatRange(low, high) {
  const safeLow = Number(low) || 0
  const safeHigh = Number(high) || safeLow
  if (safeHigh !== safeLow) return `${formatKes(safeLow)} – ${formatKes(safeHigh)}`
  return formatKes(safeLow)
}

// Transparent breakdown of the indicative estimate. Used in the desktop
// preview panel, the mobile estimate sheet and the final review step.
export default function EstimateBreakdown({ estimate, compact = false }) {
  if (!estimate) return null
  const {
    manualAssessmentRequired,
    manualReviewReasons = [],
    incompleteReasons = [],
    unquotedItems = [],
    baseCost,
    baseCostHigh,
    contingency,
    subtotal,
    subtotalHigh,
    vat,
    total,
    totalHigh,
    hasRange,
    disclaimer,
    pricingStatus,
    pricingVersion,
  } = estimate

  const reasons = [...new Set([...manualReviewReasons, ...incompleteReasons, ...unquotedItems])]

  return (
    <div className={`estimate${compact ? ' estimate--compact' : ''}`}>
      {manualAssessmentRequired ? (
        <div className="estimate__manual">
          <p className="estimate__manual-title">We’ll review your project details</p>
          <p className="estimate__manual-copy">
            Some specifications need a closer look from our team, so no automated total is shown
            yet — that’s not an error. You can still submit this request; Renocon will review
            everything and prepare a formal quotation after assessment.
          </p>
        </div>
      ) : (
        <dl className="estimate__rows">
          <div className="estimate__row">
            <dt>Base project cost</dt>
            <dd>{formatRange(baseCost, baseCostHigh)}</dd>
          </div>

          {contingency?.applied ? (
            <div className="estimate__row estimate__row--contingency">
              <dt>Contingency allowance ({Math.round(contingency.rate * 100)}%)</dt>
              <dd>{formatRange(contingency.amount, contingency.amountHigh)}</dd>
            </div>
          ) : null}

          <div className="estimate__row estimate__row--subtotal">
            <dt>Estimated subtotal</dt>
            <dd>{formatRange(subtotal, subtotalHigh)}</dd>
          </div>

          <div className="estimate__row">
            <dt>
              {vat?.label || 'VAT'}
              {vat?.enabled ? ` (${Math.round(vat.rate * 100)}%)` : ''}
            </dt>
            <dd>
              {vat?.enabled ? formatRange(vat.amount, vat.amountHigh) : 'Not currently applied'}
            </dd>
          </div>

          <div className="estimate__row estimate__row--total">
            <dt>Indicative total</dt>
            <dd>{formatEstimateTotal(estimate)}</dd>
          </div>
        </dl>
      )}

      {contingency?.applied && contingency.explanation ? (
        <p className="estimate__note estimate__note--contingency">{contingency.explanation}</p>
      ) : null}

      {!compact && !manualAssessmentRequired && !vat?.enabled ? (
        <p className="estimate__note">
          VAT is shown as not applied pending confirmation of Renocon’s tax registration and
          applicable treatment. {vat?.note || ''}
        </p>
      ) : null}

      {hasRange && !manualAssessmentRequired ? (
        <p className="estimate__note">
          A range is shown where simple measurements or allowances apply. The final figure is
          confirmed after assessment.
        </p>
      ) : null}

      {reasons.length > 0 ? (
        <details className="estimate__reasons">
          <summary>
            {manualAssessmentRequired
              ? 'Why a manual assessment is needed'
              : `Items requiring confirmation (${reasons.length})`}
          </summary>
          <ul>
            {reasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        </details>
      ) : null}

      {disclaimer ? <p className="estimate__disclaimer">{disclaimer}</p> : null}

      {!compact && (pricingVersion || pricingStatus) ? (
        <p className="estimate__version">
          <span className="pill pill--provisional">{pricingStatus === 'APPROVED' ? 'APPROVED' : 'UNAPPROVED'}</span>
          <span>Provisional pricing configuration {pricingVersion}</span>
        </p>
      ) : null}
    </div>
  )
}
