import Picture from '../Picture'
import EstimateBreakdown from './EstimateBreakdown'
import { formatEstimateTotal } from '../../../shared/pricing-engine.js'
import { describeProjectType, describeService } from '../../../shared/builder-summary.js'
import { SERVICE_LABELS } from '../../../shared/builder-schema.js'
import {
  MATERIAL_SWATCHES,
  SERVICE_MEDIA,
  WARDROBE_MATERIAL_SWATCHES,
  WORKTOP_SWATCHES,
  previewFor,
} from '../../data/builder'

function swatchesFor(activeService, configs) {
  const cfg = configs?.[activeService] ?? {}
  const chips = []
  if (activeService === 'kitchens') {
    const cabinet = MATERIAL_SWATCHES[cfg.cabinetMaterial]
    if (cabinet) chips.push({ key: 'cabinet', role: 'Cabinet', ...cabinet })
    const worktop = WORKTOP_SWATCHES[cfg.worktopMaterial]
    if (worktop) chips.push({ key: 'worktop', role: 'Worktop', ...worktop })
  } else if (activeService === 'wardrobes') {
    const material = WARDROBE_MATERIAL_SWATCHES[cfg.material]
    if (material) chips.push({ key: 'material', role: 'Finish', ...material })
  } else if (activeService === 'furniture') {
    const material = MATERIAL_SWATCHES[cfg.materialPreference]
    if (material) chips.push({ key: 'material', role: 'Material', ...material })
  }
  return chips
}

function conciseSummaryRows(activeService, configs) {
  if (!activeService) return []
  const rows = describeService(activeService, configs?.[activeService]) || []
  return rows
    .filter((row) => row.value && row.value !== 'Not selected' && row.value !== 'Not provided')
    .slice(0, 5)
}

export default function PreviewPanel({ step, state, activeService, estimate }) {
  const { projectType, services, configs } = state
  const media = previewFor({ step, projectType, services, activeService })
  const chips = step >= 3 ? swatchesFor(activeService, configs) : []
  const summaryRows = step >= 3 ? conciseSummaryRows(activeService, configs) : []
  const activeMeta = activeService ? SERVICE_MEDIA[activeService] : null

  return (
    <aside className="preview" aria-label="Project preview and live estimate">
      <figure className="preview__stage" key={media.photo}>
        <Picture
          slug={media.photo}
          sizes="(max-width: 1040px) 92vw, (max-width: 1480px) 44vw, 640px"
          alt={media.alt}
          eager
        />
        <figcaption className="preview__caption">
          <span className="preview__caption-mark" aria-hidden="true" />
          {step === 3 && activeMeta ? activeMeta.caption : media.caption}
        </figcaption>
      </figure>

      {chips.length > 0 ? (
        <div className="preview__materials" aria-label="Selected materials and finishes">
          {chips.map((chip) => (
            <span className="preview__material" key={chip.key}>
              <span className={`swatch swatch--chip ${chip.swatch}`} aria-hidden="true" />
              <span className="preview__material-text">
                <span className="preview__material-role">{chip.role}</span>
                <span className="preview__material-name">{chip.label}</span>
              </span>
            </span>
          ))}
          <span className="preview__material-note">
            Swatches are indicative; actual finishes are confirmed at assessment.
          </span>
        </div>
      ) : null}

      <div className="preview__summary">
        <p className="preview__eyebrow">Your project</p>
        <p className="preview__type">{projectType ? describeProjectType(projectType) : 'Project type not selected'}</p>
        {services.length > 0 ? (
          <ul className="preview__services" aria-label="Selected services">
            {services.map((key) => (
              <li
                key={key}
                className={`preview__service${key === activeService && step === 3 ? ' is-active' : ''}`}
              >
                {SERVICE_LABELS[key] || key}
              </li>
            ))}
          </ul>
        ) : (
          <p className="preview__empty">Choose the services you need and they will appear here.</p>
        )}

        {summaryRows.length > 0 ? (
          <dl className="preview__specs">
            {summaryRows.map((row) => (
              <div key={row.label}>
                <dt>{row.label}</dt>
                <dd>{row.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
      </div>

      <section className="preview__estimate" aria-label="Live indicative estimate" aria-live="polite">
        <div className="preview__estimate-head">
          <p className="preview__estimate-label">Live indicative estimate</p>
          <span className="pill pill--provisional">
            {estimate?.pricingStatus === 'APPROVED' ? 'APPROVED' : 'UNAPPROVED'}
          </span>
        </div>
        {services.length === 0 ? (
          <p className="estimate__note estimate__note--placeholder">
            Choose a service to see an indicative estimate. Figures are indicative only and never a
            confirmed quotation.
          </p>
        ) : (
          <EstimateBreakdown estimate={estimate} compact />
        )}
      </section>
    </aside>
  )
}

export function MobileEstimateBar({ estimate, open, onToggle, hasServices = true }) {
  const totalText = !hasServices
    ? 'Not yet calculated'
    : estimate?.manualAssessmentRequired
      ? 'Reviewed by our team'
      : formatEstimateTotal(estimate)
  return (
    <div className="estimate-bar" role="region" aria-label="Indicative estimate">
      <button
        type="button"
        className="estimate-bar__button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls="mobile-estimate-sheet"
      >
        <span className="estimate-bar__label">
          Indicative estimate
          <span className="estimate-bar__sub">Not a confirmed quotation</span>
        </span>
        <span className="estimate-bar__total">{totalText || '—'}</span>
        <span className="estimate-bar__icon" aria-hidden="true">
          <svg viewBox="0 0 16 16" width="14" height="14" focusable="false">
            <path
              d={open ? 'M3 10l5-5 5 5' : 'M3 6l5 5 5-5'}
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      </button>
      {open ? (
        <div className="estimate-sheet" id="mobile-estimate-sheet">
          <div className="estimate-sheet__head">
            <p className="preview__estimate-label">Live indicative estimate</p>
            <span className="pill pill--provisional">
              {estimate?.pricingStatus === 'APPROVED' ? 'APPROVED' : 'UNAPPROVED'}
            </span>
          </div>
          {hasServices ? (
            <EstimateBreakdown estimate={estimate} />
          ) : (
            <p className="estimate__note">
              Choose a service to see an indicative estimate. Figures are indicative only and never
              a confirmed quotation.
            </p>
          )}
        </div>
      ) : null}
    </div>
  )
}
