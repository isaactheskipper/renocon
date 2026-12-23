import ConfigSection from './ConfigSection'
import { CheckboxRow, ChoiceCard, TextArea, TextField } from './BuilderFields'
import Picture from '../Picture'
import {
  FURNITURE_CATEGORIES,
  FURNITURE_DESIGN_PREFERENCES,
  FURNITURE_MATERIALS,
  getFurnitureCategory,
} from '../../../shared/builder-schema.js'

export default function FurnitureForm({ config, errors, update }) {
  const category = getFurnitureCategory(config.category)
  const dims = config.dimensions ?? {}
  const setDim = (key, value) => update({ dimensions: { ...dims, [key]: value } })

  const chooseCategory = (key) => {
    if (key === config.category) return
    // Dimensions are category-specific (a sofa is not measured like a desk).
    update({ category: key, dimensions: {} })
  }

  return (
    <div className="cfg-form">
      <ConfigSection
        title="What would you like made?"
        hint="Each furniture type is configured differently — choose one to see its own measurements."
      >
        <div className="cfg-grid cfg-grid--furniture" role="radiogroup" aria-label="Furniture type">
          {FURNITURE_CATEGORIES.map((item, index) => {
            const isLast = index === FURNITURE_CATEGORIES.length - 1
            const sizes = isLast
              ? '(max-width: 720px) 92vw, (max-width: 1220px) 92vw, 440px'
              : '(max-width: 720px) 46vw, (max-width: 1220px) 46vw, 220px'
            return (
              <ChoiceCard
                key={item.key}
                name="furniture-category"
                value={item.key}
                checked={config.category === item.key}
                onChange={() => chooseCategory(item.key)}
                title={item.label}
                description={item.note}
                className="choice-card--compact"
                media={
                  <span className="choice-card__photo">
                    <Picture slug={item.photo} sizes={sizes} alt="" />
                  </span>
                }
              />
            )
          })}
        </div>
        {errors.category ? (
          <p className="bf-error" role="alert">
            {errors.category}
          </p>
        ) : null}
      </ConfigSection>

      {category ? (
        <>
          <ConfigSection title={`${category.label} details`}>
            <div className="cfg-fields cfg-fields--2">
              <TextField
                id="furniture-quantity"
                label="Quantity"
                value={config.quantity}
                onChange={(value) => update({ quantity: value })}
                unit="pcs"
                inputMode="numeric"
                placeholder="1"
                error={errors.quantity}
                hint="How many pieces do you need?"
              />
            </div>

            {category.dims.length > 0 ? (
              <>
                <div className="cfg-fields cfg-fields--3">
                  {category.dims.map((dim) => (
                    <TextField
                      key={dim.key}
                      id={`furniture-dim-${dim.key}`}
                      label={dim.label}
                      value={dims[dim.key] ?? ''}
                      onChange={(value) => setDim(dim.key, value)}
                      unit={dim.key === 'seats' ? 'seats' : 'cm'}
                      inputMode={dim.key === 'seats' ? 'numeric' : 'decimal'}
                      placeholder={dim.placeholder}
                      error={errors[`dimensions.${dim.key}`]}
                    />
                  ))}
                </div>
                {errors.dimensions ? (
                  <p className="bf-error" role="alert">
                    {errors.dimensions}
                  </p>
                ) : null}
                <div className="cfg-checks cfg-checks--spaced">
                  <CheckboxRow
                    id="furniture-needs-measure"
                    checked={Boolean(config.needsMeasure)}
                    onChange={(checked) => update({ needsMeasure: checked })}
                    label="I need Renocon to measure"
                    description="Continue without dimensions — approximate sizes will be confirmed at assessment."
                  />
                </div>
              </>
            ) : null}
          </ConfigSection>

          <ConfigSection title="Material & finish">
            <p className="cfg-sublabel" id="furniture-material-label">
              Material preference
            </p>
            <div className="cfg-grid cfg-grid--3" role="radiogroup" aria-labelledby="furniture-material-label">
              {FURNITURE_MATERIALS.map((item) => (
                <ChoiceCard
                  key={item.key}
                  name="furniture-material"
                  value={item.key}
                  checked={config.materialPreference === item.key}
                  onChange={() => update({ materialPreference: item.key })}
                  title={item.label}
                />
              ))}
            </div>
            {errors.materialPreference ? (
              <p className="bf-error" role="alert">
                {errors.materialPreference}
              </p>
            ) : null}

            <div className="cfg-fields cfg-fields--2 cfg-fields--spaced">
              <TextField
                id="furniture-colour"
                label="Colour or finish"
                value={config.colourFinish}
                onChange={(value) => update({ colourFinish: value })}
                placeholder="e.g. Warm walnut stain, matte"
                error={errors.colourFinish}
                required
              />
            </div>
          </ConfigSection>

          <ConfigSection title="Design preference">
            <div className="cfg-grid cfg-grid--4" role="radiogroup" aria-label="Design preference">
              {FURNITURE_DESIGN_PREFERENCES.map((item) => (
                <ChoiceCard
                  key={item.key}
                  name="furniture-design"
                  value={item.key}
                  checked={config.designPreference === item.key}
                  onChange={() => update({ designPreference: item.key })}
                  title={item.label}
                />
              ))}
            </div>
            {errors.designPreference ? (
              <p className="bf-error" role="alert">
                {errors.designPreference}
              </p>
            ) : null}
          </ConfigSection>

          <ConfigSection title="Special requirements">
            <TextArea
              id="furniture-special"
              label={category.key === 'otherCustom' ? 'Describe the custom piece' : 'Anything specific to this piece?'}
              value={config.specialRequirements}
              onChange={(value) => update({ specialRequirements: value })}
              placeholder="Dimensions, hardware, styling references, intended room…"
              maxLength={2000}
              required={category.key === 'otherCustom'}
              error={errors.specialRequirements}
            />
            <p className="cfg-fineprint">
              Furniture prices are indicative starting prices — not fixed quotations. No material or
              dimension multipliers are applied.
            </p>
          </ConfigSection>
        </>
      ) : null}
    </div>
  )
}
