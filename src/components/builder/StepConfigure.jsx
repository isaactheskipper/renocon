import { formatKes } from '../../../shared/pricing-engine.js'
import { SERVICE_DEFINITIONS, SERVICE_LABELS } from '../../../shared/builder-schema.js'
import { formatRange } from './EstimateBreakdown'
import KitchenForm from './KitchenForm'
import WardrobeForm from './WardrobeForm'
import CncForm from './CncForm'
import FurnitureForm from './FurnitureForm'
import FitoutForm from './FitoutForm'

const FORMS = {
  kitchens: KitchenForm,
  wardrobes: WardrobeForm,
  cnc: CncForm,
  furniture: FurnitureForm,
  fitouts: FitoutForm,
}

function ServiceContribution({ result }) {
  if (!result) return null
  return (
    <section className="service-contribution" aria-label={`${result.label} indicative contribution`}>
      <div className="service-contribution__head">
        <p className="service-contribution__title">{result.label} — indicative contribution</p>
        {result.manualOnly || result.lineItems.length === 0 ? (
          <span className="pill pill--manual">Manual quotation</span>
        ) : (
          <span className="service-contribution__amount">{formatRange(result.subtotal, result.subtotalHigh)}</span>
        )}
      </div>

      {result.lineItems.length > 0 ? (
        <ul className="service-contribution__lines">
          {result.lineItems.map((item) => (
            <li key={item.key}>
              <span className="service-contribution__line-main">
                <span>{item.label}</span>
                <span className="service-contribution__line-detail">{item.detail}</span>
              </span>
              <span className="service-contribution__line-amount">
                {formatRange(item.amount, item.amountHigh)}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="service-contribution__empty">
          No automatic price applies to the current selection — this service will be quoted manually
          by Renocon.
        </p>
      )}

      {result.unquotedItems?.length > 0 ? (
        <div className="service-contribution__flags">
          <p className="service-contribution__flags-title">For manual quotation</p>
          <ul>
            {result.unquotedItems.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {result.incompleteReasons?.length > 0 ? (
        <div className="service-contribution__flags service-contribution__flags--soft">
          <p className="service-contribution__flags-title">To be confirmed</p>
          <ul>
            {result.incompleteReasons.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {result.complete && result.lineItems.length > 0 ? (
        <p className="service-contribution__complete">
          Specifications are complete for this service. Base cost only — no contingency applies.
        </p>
      ) : null}
    </section>
  )
}

export default function StepConfigure({
  services,
  activeService,
  configs,
  errorsByService,
  estimate,
  onSelectService,
  onUpdateConfig,
  hasErrors,
}) {
  const definition = SERVICE_DEFINITIONS.find((item) => item.key === activeService)
  const Form = FORMS[activeService]
  const result = estimate?.services?.find((item) => item.key === activeService)

  return (
    <div className="step" key="step-3">
      <p className="step__intro">
        Configure each selected service below. Your specifications and indicative cost are kept
        separately for every service.
      </p>

      <div className="svc-tabs" role="tablist" aria-label="Selected services">
        {services.map((key) => {
          const invalid = Object.keys(errorsByService[key] || {}).length > 0
          const active = key === activeService
          return (
            <button
              key={key}
              type="button"
              role="tab"
              id={`svc-tab-${key}`}
              aria-selected={active}
              aria-controls={`svc-panel-${key}`}
              tabIndex={active ? 0 : -1}
              className={`svc-tab${active ? ' is-active' : ''}${invalid ? ' has-issues' : ''}`}
              onClick={() => onSelectService(key)}
              onKeyDown={(event) => {
                if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
                event.preventDefault()
                const index = services.indexOf(key)
                const next = event.key === 'ArrowRight'
                  ? services[(index + 1) % services.length]
                  : services[(index - 1 + services.length) % services.length]
                onSelectService(next)
                window.requestAnimationFrame(() => document.getElementById(`svc-tab-${next}`)?.focus())
              }}
            >
              <span>{SERVICE_LABELS[key]}</span>
              <span
                className={`svc-tab__status${invalid ? ' is-issues' : ' is-ok'}`}
                aria-label={invalid ? 'Needs attention' : 'Details complete'}
              >
                {invalid ? '!' : '✓'}
              </span>
            </button>
          )
        })}
      </div>

      {services.length > 1 && hasErrors ? (
        <p className="step__alert" role="status">
          Some services still need attention before you continue. Incomplete services are marked with
          “!” above.
        </p>
      ) : null}

      {definition && Form ? (
        <div
          className="svc-panel"
          key={activeService}
          role="tabpanel"
          id={`svc-panel-${activeService}`}
          aria-labelledby={`svc-tab-${activeService}`}
        >
          <div className="svc-panel__head">
            <div>
              <h2 className="svc-panel__title">{definition.label}</h2>
              <p className="svc-panel__copy">{definition.description}</p>
            </div>
          </div>

          <Form
            config={configs[activeService]}
            errors={errorsByService[activeService] || {}}
            update={(patch) => onUpdateConfig(activeService, patch)}
          />

          <ServiceContribution result={result} />
        </div>
      ) : (
        <p className="step__note">Select at least one service to configure.</p>
      )}
    </div>
  )
}
