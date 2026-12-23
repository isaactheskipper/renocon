import ConfigSection from './ConfigSection'
import { SelectField, TextArea, TextField } from './BuilderFields'
import FileUploader from './FileUploader'
import { BUDGET_RANGES } from '../../../shared/builder-schema.js'

export default function StepDetails({
  details,
  customer,
  attachments,
  errors,
  limits,
  projectType,
  onChangeDetails,
  onChangeCustomer,
  onChangeAttachments,
}) {
  const budgetOptions = [
    { value: '', label: 'Select a budget range (optional)' },
    ...BUDGET_RANGES.map((range) => ({ value: range, label: range })),
  ]

  return (
    <div className="step" key="step-4">
      <p className="step__intro">
        Tell us where the project is and how to reach you. Upload any photographs, plans or
        reference drawings that will help us understand the brief.
      </p>

      <ConfigSection title="Project details" className="cfg-section--first">
        <div className="cfg-fields cfg-fields--2">
          <TextField
            id="details-location"
            label="Project location"
            value={details.location}
            onChange={(value) => onChangeDetails({ location: value })}
            placeholder="Town or city"
            hint="e.g. Nairobi, Karen or Mombasa."
            required
            error={errors['details.location']}
            autoComplete="address-level2"
            maxLength={120}
          />
          <TextField
            id="details-address"
            label="Project address or area"
            value={details.address}
            onChange={(value) => onChangeDetails({ address: value })}
            placeholder="Estate, street or building"
            required
            error={errors['details.address']}
            maxLength={200}
          />
          <SelectField
            id="details-budget"
            label="Budget range (optional)"
            value={details.budget || ''}
            onChange={(value) => onChangeDetails({ budget: value })}
            options={budgetOptions}
            error={errors['details.budget']}
            hint="Helps us tailor the formal quotation. Optional."
          />
        </div>
        <div className="cfg-fields">
          <TextArea
            id="details-notes"
            label="Project notes"
            value={details.notes}
            onChange={(value) => onChangeDetails({ notes: value })}
            placeholder="Timelines, priorities, site access, existing finishes, anything that matters to the brief…"
            maxLength={2000}
            error={errors['details.notes']}
          />
        </div>
      </ConfigSection>

      <ConfigSection
        title="Upload photographs & drawings"
        hint="Images and PDF architectural plans help us assess the space accurately. Files stay private to the Renocon team."
      >
        <FileUploader attachments={attachments} onChange={onChangeAttachments} limits={limits} />
        {errors.attachments ? (
          <p className="bf-error" role="alert">
            {errors.attachments}
          </p>
        ) : null}
      </ConfigSection>

      <ConfigSection title="Your details" hint="We will use these details to acknowledge your request and prepare the formal quotation.">
        <div className="cfg-fields cfg-fields--2">
          <TextField
            id="customer-name"
            label="Full name"
            value={customer.name}
            onChange={(value) => onChangeCustomer({ name: value })}
            placeholder="Your full name"
            required
            autoComplete="name"
            error={errors['customer.name']}
            maxLength={100}
          />
          <TextField
            id="customer-email"
            label="Email address"
            type="email"
            value={customer.email}
            onChange={(value) => onChangeCustomer({ email: value })}
            placeholder="you@example.com"
            required
            autoComplete="email"
            inputMode="email"
            error={errors['customer.email']}
            maxLength={254}
          />
          <TextField
            id="customer-phone"
            label="Phone number"
            type="tel"
            value={customer.phone}
            onChange={(value) => onChangeCustomer({ phone: value })}
            placeholder="+254 7xx xxx xxx"
            required
            autoComplete="tel"
            inputMode="tel"
            error={errors['customer.phone']}
            hint="Kenyan or international numbers are welcome."
            maxLength={40}
          />
          <TextField
            id="customer-company"
            label={projectType === 'commercial' ? 'Company name (optional)' : 'Company name (optional)'}
            value={customer.company}
            onChange={(value) => onChangeCustomer({ company: value })}
            placeholder="If enquiring for a business"
            autoComplete="organization"
            error={errors['customer.company']}
            maxLength={120}
          />
        </div>
      </ConfigSection>
    </div>
  )
}
