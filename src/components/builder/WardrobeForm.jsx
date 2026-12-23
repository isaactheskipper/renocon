import ConfigSection from './ConfigSection'
import { CheckboxRow, ChoiceCard, TextArea, TextField } from './BuilderFields'
import {
  LIMITS,
  MATERIAL_OPTIONS,
  WARDROBE_OPTIONS,
  WARDROBE_MEASUREMENT_MODES,
  WARDROBE_TYPES,
} from '../../../shared/builder-schema.js'
import { WARDROBE_MATERIAL_SWATCHES } from '../../data/builder'

export default function WardrobeForm({ config, errors, update }) {
  const setSimple = (patch) => update({ simple: { ...config.simple, ...patch } })
  const setAdvanced = (patch) => update({ advanced: { ...config.advanced, ...patch } })
  const sections = Array.isArray(config.advanced?.sections) && config.advanced.sections.length
    ? config.advanced.sections
    : [{ width: '', height: '' }]

  const setSection = (index, patch) => {
    const next = sections.map((section, i) => (i === index ? { ...section, ...patch } : section))
    setAdvanced({ sections: next })
  }
  const addSection = () => {
    if (sections.length >= LIMITS.maxSections) return
    setAdvanced({ sections: [...sections, { width: '', height: '' }] })
  }
  const removeSection = (index) => {
    if (sections.length <= 1) return
    setAdvanced({ sections: sections.filter((_, i) => i !== index) })
  }
  const toggleOption = (key, checked) => {
    const current = Array.isArray(config.options) ? config.options : []
    update({
      options: checked ? [...new Set([...current, key])] : current.filter((item) => item !== key),
    })
  }

  return (
    <div className="cfg-form">
      <ConfigSection title="Wardrobe type" hint="Choose the closest match — we will confirm the construction at assessment.">
        <div className="cfg-grid cfg-grid--2" role="radiogroup" aria-label="Wardrobe type">
          {WARDROBE_TYPES.map((item) => (
            <ChoiceCard
              key={item.key}
              name="wardrobe-type"
              value={item.key}
              checked={config.type === item.key}
              onChange={() => update({ type: item.key })}
              title={item.label}
              description={item.note}
            />
          ))}
        </div>
        {errors.type ? (
          <p className="bf-error" role="alert">
            {errors.type}
          </p>
        ) : null}
      </ConfigSection>

      <ConfigSection
        title="Measurements"
        hint="All dimensions are in metres. Share what you know, or ask Renocon to measure."
      >
        <div className="cfg-grid cfg-grid--3" role="radiogroup" aria-label="Wardrobe measurement method">
          {WARDROBE_MEASUREMENT_MODES.map((item) => (
            <ChoiceCard
              key={item.key}
              name="wardrobe-measurement-mode"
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
          <div className="cfg-fields cfg-fields--3">
            <TextField
              id="wardrobe-simple-width"
              label="Approximate width"
              value={config.simple.width}
              onChange={(value) => setSimple({ width: value })}
              unit="m"
              inputMode="decimal"
              placeholder="e.g. 2.4"
              error={errors['simple.width']}
            />
            <TextField
              id="wardrobe-simple-height"
              label="Approximate height"
              value={config.simple.height}
              onChange={(value) => setSimple({ height: value })}
              unit="m"
              inputMode="decimal"
              placeholder="e.g. 2.4"
              error={errors['simple.height']}
            />
            <TextField
              id="wardrobe-simple-depth"
              label="Approximate depth"
              value={config.simple.depth}
              onChange={(value) => setSimple({ depth: value })}
              unit="m"
              inputMode="decimal"
              placeholder="e.g. 0.6"
              error={errors['simple.depth']}
            />
          </div>
        ) : null}

        {config.measurementMode === 'advanced' ? (
          <div className="cfg-sections">
            <p className="cfg-inforow">
              Add each wardrobe section with its width and height in metres. Depth applies to the whole
              wardrobe.
            </p>
            {sections.map((section, index) => {
              const widthError = errors[`advanced.sections.${index}.width`]
              const heightError = errors[`advanced.sections.${index}.height`]
              return (
                <fieldset className="cfg-section-row" key={`section-${index}`}>
                  <legend>Section {index + 1}</legend>
                  <TextField
                    id={`wardrobe-section-${index}-width`}
                    label="Width"
                    value={section.width}
                    onChange={(value) => setSection(index, { width: value })}
                    unit="m"
                    inputMode="decimal"
                    placeholder="e.g. 1.2"
                    error={widthError}
                  />
                  <TextField
                    id={`wardrobe-section-${index}-height`}
                    label="Height"
                    value={section.height}
                    onChange={(value) => setSection(index, { height: value })}
                    unit="m"
                    inputMode="decimal"
                    placeholder="e.g. 2.4"
                    error={heightError}
                  />
                  <button
                    type="button"
                    className="btn btn--text cfg-section-row__remove"
                    onClick={() => removeSection(index)}
                    disabled={sections.length <= 1}
                    aria-label={`Remove section ${index + 1}`}
                  >
                    Remove
                  </button>
                </fieldset>
              )
            })}
            {errors['advanced.sections'] ? (
              <p className="bf-error" role="alert">
                {errors['advanced.sections']}
              </p>
            ) : null}
            <div className="cfg-section-actions">
              <button
                type="button"
                className="btn btn--ghost btn--small"
                onClick={addSection}
                disabled={sections.length >= LIMITS.maxSections}
              >
                Add section
              </button>
              <span className="cfg-fineprint">Up to {LIMITS.maxSections} sections.</span>
            </div>
            <div className="cfg-fields cfg-fields--3">
              <TextField
                id="wardrobe-adv-depth"
                label="Depth"
                value={config.advanced.depth}
                onChange={(value) => setAdvanced({ depth: value })}
                unit="m"
                inputMode="decimal"
                placeholder="e.g. 0.6"
                error={errors['advanced.depth']}
              />
            </div>
          </div>
        ) : null}

        {config.measurementMode === 'measure' ? (
          <p className="cfg-notice">
            Renocon will arrange a site measure. Your wardrobe will be flagged for review and priced
            after assessment — you can continue without entering any dimensions.
          </p>
        ) : null}
      </ConfigSection>

      <ConfigSection title="Material & finish">
        <div className="cfg-grid cfg-grid--swatches" role="radiogroup" aria-label="Wardrobe material and finish">
          {MATERIAL_OPTIONS.map((item) => (
            <ChoiceCard
              key={item.key}
              name="wardrobe-material"
              value={item.key}
              checked={config.material === item.key}
              onChange={() => update({ material: item.key })}
              title={item.label}
              description={item.note}
              media={
                <span
                  className={`swatch swatch--tile ${WARDROBE_MATERIAL_SWATCHES[item.key]?.swatch || ''}`}
                  aria-hidden="true"
                />
              }
            />
          ))}
        </div>
        {errors.material ? (
          <p className="bf-error" role="alert">
            {errors.material}
          </p>
        ) : null}
        <p className="cfg-fineprint">Swatches are indicative; material availability is confirmed by Renocon.</p>
      </ConfigSection>

      <ConfigSection
        title="Additional options"
        hint="Mirror doors are charged once as an additional line — doors are not double-charged."
      >
        <CheckboxRow
          id="wardrobe-mirror-doors"
          checked={Boolean(config.mirrorDoors)}
          onChange={(checked) => update({ mirrorDoors: checked })}
          label="Mirror doors"
          description="Additional mirror rate per m² of wardrobe front area, applied once."
        />
        <div className="cfg-checks cfg-checks--2 cfg-checks--spaced">
          {WARDROBE_OPTIONS.map((item) => (
            <CheckboxRow
              key={item.key}
              id={`wardrobe-option-${item.key}`}
              checked={Array.isArray(config.options) && config.options.includes(item.key)}
              onChange={(checked) => toggleOption(item.key, checked)}
              label={item.label}
            />
          ))}
        </div>
        {errors.mirrorDoors ? (
          <p className="bf-error" role="alert">
            {errors.mirrorDoors}
          </p>
        ) : null}
        {errors.options ? (
          <p className="bf-error" role="alert">
            {errors.options}
          </p>
        ) : null}
      </ConfigSection>

      <ConfigSection title="Notes for this wardrobe">
        <TextArea
          id="wardrobe-notes"
          label="Anything else we should know?"
          value={config.notes}
          onChange={(value) => update({ notes: value })}
          placeholder="Room conditions, door direction, preferred interior layout…"
          maxLength={2000}
          error={errors.notes}
        />
      </ConfigSection>
    </div>
  )
}
