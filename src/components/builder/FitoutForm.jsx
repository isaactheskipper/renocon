import ConfigSection from './ConfigSection'
import { CheckboxRow, ChoiceCard, SelectField, TextArea, TextField } from './BuilderFields'
import Picture from '../Picture'
import {
  FITOUT_AREAS,
  FITOUT_FINISH_LEVELS,
  FITOUT_PROPERTY_TYPES,
} from '../../../shared/builder-schema.js'

export default function FitoutForm({ config, errors, update }) {
  const areas = Array.isArray(config.areas) ? config.areas : []
  const isResidential = config.propertyType === 'residential'

  const toggleArea = (key, checked) => {
    update({ areas: checked ? [...new Set([...areas, key])] : areas.filter((item) => item !== key) })
  }

  return (
    <div className="cfg-form">
      <ConfigSection title="Property type" hint="Residential and commercial fit-outs are priced separately.">
        <div className="cfg-grid cfg-grid--2 cfg-grid--property" role="radiogroup" aria-label="Property type">
          {FITOUT_PROPERTY_TYPES.map((item) => (
            <ChoiceCard
              key={item.key}
              name="fitout-property-type"
              value={item.key}
              checked={config.propertyType === item.key}
              onChange={() => update({ propertyType: item.key })}
              title={item.label}
              description={
                item.key === 'office'
                  ? 'Workplaces and corporate offices.'
                  : item.key === 'retailCommercial'
                    ? 'Shops, hospitality and commercial premises.'
                    : item.key === 'residential'
                      ? 'Homes and private interiors — assessed on a separate residential model.'
                      : 'Something else — we will review the scope with you.'
              }
            />
          ))}
        </div>
        {errors.propertyType ? (
          <p className="bf-error" role="alert">
            {errors.propertyType}
          </p>
        ) : null}
        {isResidential ? (
          <p className="cfg-notice">
            Residential fit-outs use a separate pricing model. Commercial rates are never applied —
            your request will be referred for manual assessment.
          </p>
        ) : null}
      </ConfigSection>

      <ConfigSection title="Project scope" hint="Select all the areas involved.">
        <div className="cfg-checks cfg-checks--2">
          {FITOUT_AREAS.map((item) => (
            <CheckboxRow
              key={item.key}
              id={`fitout-area-${item.key}`}
              checked={areas.includes(item.key)}
              onChange={(checked) => toggleArea(item.key, checked)}
              label={item.label}
            />
          ))}
        </div>
        {errors.areas ? (
          <p className="bf-error" role="alert">
            {errors.areas}
          </p>
        ) : null}
      </ConfigSection>

      <ConfigSection
        title="Measurements"
        hint="An approximate floor area is enough. If you do not know it, ask Renocon to measure."
      >
        <div className="cfg-fields cfg-fields--2">
          <TextField
            id="fitout-area"
            label="Approximate floor area"
            value={config.floorAreaSqm}
            onChange={(value) => update({ floorAreaSqm: value })}
            unit="m²"
            inputMode="decimal"
            placeholder="e.g. 180"
            error={errors.floorAreaSqm}
            hint={config.needsMeasure ? 'Optional — Renocon will measure.' : 'Required unless Renocon is measuring.'}
          />
          <TextField
            id="fitout-rooms"
            label="Number of rooms or spaces"
            value={config.rooms}
            onChange={(value) => update({ rooms: value })}
            unit="spaces"
            inputMode="numeric"
            placeholder="e.g. 6"
            error={errors.rooms}
            hint="Optional — an approximation is fine."
          />
          <SelectField
            id="fitout-drawings"
            label="Are architectural drawings available?"
            value={config.drawingsAvailable || 'unknown'}
            onChange={(value) => update({ drawingsAvailable: value })}
            options={[
              { value: 'unknown', label: 'Not sure yet' },
              { value: 'yes', label: 'Yes — available' },
              { value: 'no', label: 'No drawings available' },
            ]}
            error={errors.drawingsAvailable}
          />
        </div>
        <div className="cfg-checks cfg-checks--spaced">
          <CheckboxRow
            id="fitout-needs-measure"
            checked={Boolean(config.needsMeasure)}
            onChange={(checked) => update({ needsMeasure: checked })}
            label="I need Renocon to measure"
            description="Continue without a floor area — the fit-out will be referred for assessment."
          />
        </div>
      </ConfigSection>

      <ConfigSection title="Finish level" hint="Choose the level that best matches the quality of finishes you have in mind.">
        <div className="cfg-grid cfg-grid--3" role="radiogroup" aria-label="Finish level">
          {FITOUT_FINISH_LEVELS.map((item) => (
            <ChoiceCard
              key={item.key}
              name="fitout-finish-level"
              value={item.key}
              checked={config.finishLevel === item.key}
              onChange={() => update({ finishLevel: item.key })}
              title={item.label}
              description={item.note}
              className="choice-card--compact"
              media={
                <span className="choice-card__photo">
                  <Picture slug={item.photo} sizes="(max-width: 720px) 45vw, 220px" alt="" />
                </span>
              }
            />
          ))}
        </div>
        {errors.finishLevel ? (
          <p className="bf-error" role="alert">
            {errors.finishLevel}
          </p>
        ) : null}
        <p className="cfg-fineprint">
          Representative photographs illustrate the finish level; final specifications are agreed in
          your formal quotation.
        </p>
      </ConfigSection>

      <ConfigSection title="Notes for this fit-out">
        <TextArea
          id="fitout-notes"
          label="Anything else we should know?"
          value={config.notes}
          onChange={(value) => update({ notes: value })}
          placeholder="Condition of the space, programme, existing services, design references…"
          maxLength={2000}
          error={errors.notes}
        />
      </ConfigSection>
    </div>
  )
}
