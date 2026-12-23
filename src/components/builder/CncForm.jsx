import ConfigSection from './ConfigSection'
import { CheckboxRow, ChoiceCard, TextArea, TextField } from './BuilderFields'
import { CNC_MATERIALS, CNC_WORK_TYPES } from '../../../shared/builder-schema.js'

export default function CncForm({ config, errors, update }) {
  const work = Array.isArray(config.workRequired) ? config.workRequired : []
  const hasCutting = work.includes('cutting')
  const hasEngraving = work.includes('engraving')

  const toggleWork = (key, checked) => {
    update({
      workRequired: checked ? [...new Set([...work, key])] : work.filter((item) => item !== key),
    })
  }

  return (
    <div className="cfg-form">
      <ConfigSection title="Material" hint="Choose the sheet material. Availability is confirmed by Renocon.">
        <div className="cfg-grid cfg-grid--2" role="radiogroup" aria-label="CNC material">
          {CNC_MATERIALS.map((item) => (
            <ChoiceCard
              key={item.key}
              name="cnc-material"
              value={item.key}
              checked={config.material === item.key}
              onChange={() => update({ material: item.key })}
              title={item.label}
              description={item.note}
            />
          ))}
        </div>
        {errors.material ? (
          <p className="bf-error" role="alert">
            {errors.material}
          </p>
        ) : null}
      </ConfigSection>

      <ConfigSection
        title="Work required"
        hint="Select everything that applies. Complex 3D carving and custom work are sent for manual quotation."
      >
        <div className="cfg-checks cfg-checks--2">
          {CNC_WORK_TYPES.map((item) => (
            <CheckboxRow
              key={item.key}
              id={`cnc-work-${item.key}`}
              checked={work.includes(item.key)}
              onChange={(checked) => toggleWork(item.key, checked)}
              label={item.label}
            />
          ))}
        </div>
        {errors.workRequired ? (
          <p className="bf-error" role="alert">
            {errors.workRequired}
          </p>
        ) : null}
      </ConfigSection>

      <ConfigSection
        title="Quantities & dimensions"
        hint={
          hasCutting
            ? 'Sheet quantity is required for cutting. Thickness and dimensions help us prepare the quotation.'
            : 'Optional details — add anything you already know.'
        }
      >
        <div className="cfg-fields cfg-fields--2">
          <TextField
            id="cnc-sheet-quantity"
            label="Sheet quantity"
            value={config.sheetQuantity}
            onChange={(value) => update({ sheetQuantity: value })}
            unit="sheets"
            inputMode="numeric"
            placeholder="e.g. 6"
            error={errors.sheetQuantity}
            hint={hasCutting ? 'Whole sheets required for cutting.' : 'Optional unless cutting is selected.'}
          />
          <TextField
            id="cnc-thickness"
            label="Material thickness"
            value={config.thickness}
            onChange={(value) => update({ thickness: value })}
            placeholder="e.g. 18 mm MDF"
            error={errors.thickness}
            hint="Where relevant."
          />
          <TextField
            id="cnc-dimensions"
            label="Sheet or panel dimensions"
            value={config.dimensions}
            onChange={(value) => update({ dimensions: value })}
            placeholder="e.g. 2440 × 1220 mm"
            error={errors.dimensions}
            hint="Where relevant."
          />
        </div>
      </ConfigSection>

      <ConfigSection title="Engraving & instructions">
        <div className="cfg-fields">
          <TextArea
            id="cnc-engraving"
            label="Engraving requirement"
            value={config.engravingRequirement}
            onChange={(value) => update({ engravingRequirement: value })}
            placeholder="Text, logo, depth, areas to engrave…"
            maxLength={2000}
            required={hasEngraving}
            error={errors.engravingRequirement}
            hint={hasEngraving ? 'Required because engraving is selected.' : 'Leave blank if no engraving is needed.'}
          />
          <TextArea
            id="cnc-instructions"
            label="Additional instructions"
            value={config.additionalInstructions}
            onChange={(value) => update({ additionalInstructions: value })}
            placeholder="File references, finish expectations, timings…"
            maxLength={2000}
            error={errors.additionalInstructions}
          />
        </div>
        <div className="cfg-checks cfg-checks--spaced">
          <CheckboxRow
            id="cnc-complex-3d"
            checked={Boolean(config.complex3d)}
            onChange={(checked) => update({ complex3d: checked })}
            label="Complex 3D carving"
            description="Sent for manual quotation — not priced automatically."
          />
        </div>
        <p className="cfg-fineprint">
          Upload design images, PDF drawings or reference files in the Project details step.
        </p>
      </ConfigSection>
    </div>
  )
}
