import ConfigSection from './ConfigSection'
import { CheckboxRow, ChoiceCard, TextArea, TextField } from './BuilderFields'
import {
  KITCHEN_ADDITIONS,
  KITCHEN_LAYOUTS,
  KITCHEN_MEASUREMENT_MODES,
  MATERIAL_OPTIONS,
  WORKTOP_OPTIONS,
} from '../../../shared/builder-schema.js'
import { MATERIAL_SWATCHES, WORKTOP_SWATCHES } from '../../data/builder'

// Simple, accurate top-down plan diagrams for each kitchen layout. Not
// decorative illustrations — each shows the counter run(s) relative to walls.
export function KitchenDiagram({ type }) {
  const counterProps = {
    fill: 'rgba(191, 36, 31, 0.16)',
    stroke: 'var(--red-deep)',
    strokeWidth: 1.2,
    strokeLinejoin: 'round',
  }
  return (
    <svg
      className="kitchen-plan"
      viewBox="0 0 120 88"
      role="img"
      aria-label={`${KITCHEN_LAYOUTS.find((item) => item.key === type)?.label || 'Kitchen'} plan diagram`}
    >
      <rect x="12" y="10" width="96" height="68" rx="1" fill="var(--paper)" stroke="var(--line-strong)" strokeWidth="1.2" />
      {type === 'straight' ? <rect x="12" y="10" width="96" height="15" {...counterProps} /> : null}
      {type === 'lShape' ? (
        <path d="M12 10 H108 V25 H27 V78 H12 Z" {...counterProps} />
      ) : null}
      {type === 'uShape' ? (
        <path d="M12 10 H108 V78 H93 V25 H27 V78 H12 Z" {...counterProps} />
      ) : null}
      {type === 'island' ? (
        <>
          <rect x="12" y="10" width="96" height="15" {...counterProps} />
          <rect x="38" y="38" width="46" height="17" rx="1" {...counterProps} />
        </>
      ) : null}
      {type === 'notSure' ? (
        <>
          <rect x="12" y="10" width="96" height="15" {...counterProps} strokeDasharray="4 3" />
          <rect x="34" y="38" width="52" height="22" rx="1" fill="none" stroke="var(--line-strong)" strokeWidth="1" strokeDasharray="3 3" />
          <text x="60" y="53" textAnchor="middle" fontSize="12" fill="var(--muted)" fontFamily="var(--sans)">
            ?
          </text>
        </>
      ) : null}
      {type === 'straight' || type === 'lShape' || type === 'uShape' || type === 'island' ? (
        <text x="64" y="54" textAnchor="middle" fontSize="6.4" letterSpacing="1.2" fill="var(--muted)" fontFamily="var(--sans)">
          PLAN VIEW
        </text>
      ) : null}
    </svg>
  )
}

export default function KitchenForm({ config, errors, update }) {
  const setSimple = (patch) => update({ simple: { ...config.simple, ...patch } })
  const setAdvanced = (patch) => update({ advanced: { ...config.advanced, ...patch } })
  const toggleAddition = (key, checked) => {
    const current = Array.isArray(config.additions) ? config.additions : []
    update({
      additions: checked ? [...new Set([...current, key])] : current.filter((item) => item !== key),
    })
  }

  return (
    <div className="cfg-form">
      <ConfigSection
        title="Kitchen layout"
        hint="Choose the plan that is closest to your space. We will confirm the layout at assessment."
      >
        <div className="cfg-grid cfg-grid--layout" role="radiogroup" aria-label="Kitchen layout">
          {KITCHEN_LAYOUTS.map((item) => (
            <ChoiceCard
              key={item.key}
              name="kitchen-layout"
              value={item.key}
              checked={config.layout === item.key}
              onChange={() => update({ layout: item.key })}
              title={item.label}
              description={item.note}
              media={
                <span className="layout-tile__plan">
                  <KitchenDiagram type={item.key} />
                </span>
              }
            />
          ))}
        </div>
        {errors.layout ? (
          <p className="bf-error" role="alert">
            {errors.layout}
          </p>
        ) : null}
      </ConfigSection>

      <ConfigSection
        title="Measurements"
        hint="Share what you know — or ask Renocon to measure. You will not be asked for measurements you do not have."
      >
        <div className="cfg-grid cfg-grid--3" role="radiogroup" aria-label="Measurement method">
          {KITCHEN_MEASUREMENT_MODES.map((item) => (
            <ChoiceCard
              key={item.key}
              name="kitchen-measurement-mode"
              value={item.key}
              checked={config.measurementMode === item.key}
              onChange={() => update({ measurementMode: item.key })}
              title={item.label}
              description={item.note}
            />
          ))}
        </div>
        {errors.measurementMode ? (
          <p className="bf-error" role="alert">
            {errors.measurementMode}
          </p>
        ) : null}

        {config.measurementMode === 'simple' ? (
          <div className="cfg-fields cfg-fields--2">
            <TextField
              id="kitchen-simple-length"
              label="Total cabinet length"
              value={config.simple.cabinetLength}
              onChange={(value) => setSimple({ cabinetLength: value })}
              unit="lm"
              inputMode="decimal"
              placeholder="e.g. 4.5"
              error={errors['simple.cabinetLength']}
              hint="Linear metres, measured along the cabinet runs."
            />
            <TextField
              id="kitchen-simple-worktop"
              label="Worktop area"
              value={config.simple.worktopArea}
              onChange={(value) => setSimple({ worktopArea: value })}
              unit="m²"
              inputMode="decimal"
              placeholder="e.g. 3.2"
              error={errors['simple.worktopArea']}
              hint="Square metres of worktop surface."
            />
            <p className="cfg-inforow">
              Simple measurements produce an allowance range for cabinetry and are flagged for
              assessment.
            </p>
          </div>
        ) : null}

        {config.measurementMode === 'advanced' ? (
          <div className="cfg-fields cfg-fields--2">
            <TextField
              id="kitchen-adv-base"
              label="Base cabinet length"
              value={config.advanced.baseLength}
              onChange={(value) => setAdvanced({ baseLength: value })}
              unit="lm"
              inputMode="decimal"
              placeholder="e.g. 3.0"
              error={errors['advanced.baseLength']}
              hint="Enter 0 if there are none."
            />
            <TextField
              id="kitchen-adv-wall"
              label="Wall cabinet length"
              value={config.advanced.wallLength}
              onChange={(value) => setAdvanced({ wallLength: value })}
              unit="lm"
              inputMode="decimal"
              placeholder="e.g. 2.0"
              error={errors['advanced.wallLength']}
              hint="Enter 0 if there are none."
            />
            <TextField
              id="kitchen-adv-tall"
              label="Tall cabinet length"
              value={config.advanced.tallLength}
              onChange={(value) => setAdvanced({ tallLength: value })}
              unit="lm"
              inputMode="decimal"
              placeholder="e.g. 1.2"
              error={errors['advanced.tallLength']}
              hint="Enter 0 if there are none."
            />
            <TextField
              id="kitchen-adv-worktop"
              label="Worktop area"
              value={config.advanced.worktopArea}
              onChange={(value) => setAdvanced({ worktopArea: value })}
              unit="m²"
              inputMode="decimal"
              placeholder="e.g. 4.0"
              error={errors['advanced.worktopArea']}
            />
            <TextField
              id="kitchen-adv-drawers"
              label="Standard drawer units"
              value={config.advanced.drawerUnits}
              onChange={(value) => setAdvanced({ drawerUnits: value })}
              unit="units"
              inputMode="numeric"
              placeholder="e.g. 4"
              error={errors['advanced.drawerUnits']}
              hint="Whole drawer units, enter 0 if none."
            />
          </div>
        ) : null}

        {config.measurementMode === 'measure' ? (
          <p className="cfg-notice">
            Renocon will arrange a site measure. Your kitchen will be flagged for review and priced
            after assessment — you can continue without entering any dimensions.
          </p>
        ) : null}
      </ConfigSection>

      <ConfigSection title="Cabinet material">
        <div className="cfg-grid cfg-grid--swatches" role="radiogroup" aria-label="Cabinet material">
          {MATERIAL_OPTIONS.map((item) => (
            <ChoiceCard
              key={item.key}
              name="kitchen-cabinet-material"
              value={item.key}
              checked={config.cabinetMaterial === item.key}
              onChange={() => update({ cabinetMaterial: item.key })}
              title={item.label}
              description={item.note}
              media={
                <span className={`swatch swatch--tile ${MATERIAL_SWATCHES[item.key]?.swatch || ''}`} aria-hidden="true" />
              }
            />
          ))}
        </div>
        {errors.cabinetMaterial ? (
          <p className="bf-error" role="alert">
            {errors.cabinetMaterial}
          </p>
        ) : null}
        <p className="cfg-fineprint">Swatches are indicative; material availability is confirmed by Renocon.</p>
      </ConfigSection>

      <ConfigSection title="Worktop">
        <div className="cfg-grid cfg-grid--swatches cfg-grid--3" role="radiogroup" aria-label="Worktop material">
          {WORKTOP_OPTIONS.map((item) => (
            <ChoiceCard
              key={item.key}
              name="kitchen-worktop-material"
              value={item.key}
              checked={config.worktopMaterial === item.key}
              onChange={() => update({ worktopMaterial: item.key })}
              title={item.label}
              description={item.note}
              media={
                <span className={`swatch swatch--tile ${WORKTOP_SWATCHES[item.key]?.swatch || ''}`} aria-hidden="true" />
              }
            />
          ))}
        </div>
        {errors.worktopMaterial ? (
          <p className="bf-error" role="alert">
            {errors.worktopMaterial}
          </p>
        ) : null}
      </ConfigSection>

      <ConfigSection
        title="Additional requirements"
        hint="Options without approved pricing are listed for manual quotation — no automatic charge is added."
      >
        <div className="cfg-checks cfg-checks--2">
          {KITCHEN_ADDITIONS.map((item) => (
            <CheckboxRow
              key={item.key}
              id={`kitchen-addition-${item.key}`}
              checked={Array.isArray(config.additions) && config.additions.includes(item.key)}
              onChange={(checked) => toggleAddition(item.key, checked)}
              label={item.label}
            />
          ))}
        </div>
        {errors.additions ? (
          <p className="bf-error" role="alert">
            {errors.additions}
          </p>
        ) : null}
      </ConfigSection>

      <ConfigSection title="Notes for this kitchen">
        <TextArea
          id="kitchen-notes"
          label="Anything else we should know?"
          value={config.notes}
          onChange={(value) => update({ notes: value })}
          placeholder="Access, appliances, colours, preferred timings…"
          maxLength={2000}
          error={errors.notes}
        />
      </ConfigSection>
    </div>
  )
}
