import { useCallback, useEffect, useMemo, useState } from 'react'
import { ApiError } from '../../lib/builderApi'
import { adminRequest } from '../../lib/adminApi'
import { SERVICE_KEYS, SERVICE_LABELS } from '../../../shared/builder-schema.js'
import Icon from './icons.jsx'
import { Alert, Skeleton, Spinner } from './ui.jsx'
import { formatDate } from './format.js'

function setDeep(object, path, value) {
  const [head, ...rest] = path
  if (rest.length === 0) return { ...object, [head]: value }
  return { ...object, [head]: setDeep(object[head] ?? {}, rest, value) }
}

function getDeep(object, path) {
  return path.reduce((current, key) => (current == null ? undefined : current[key]), object)
}

function setDeepInPlace(object, path, value) {
  let current = object
  for (let index = 0; index < path.length - 1; index += 1) {
    current = current[path[index]]
  }
  current[path[path.length - 1]] = value
}

// Kept identical to the original admin editor: these are the only fields
// written back into the pricing configuration before it is validated and
// saved by the admin Edge Function.
const RATE_PATHS = [
  ['services', 'kitchens', 'rates', 'baseCabinetPerLm'],
  ['services', 'kitchens', 'rates', 'wallCabinetPerLm'],
  ['services', 'kitchens', 'rates', 'tallCabinetPerLm'],
  ['services', 'kitchens', 'rates', 'graniteWorktopPerSqm'],
  ['services', 'kitchens', 'rates', 'quartzWorktopPerSqm'],
  ['services', 'kitchens', 'rates', 'drawerUnit'],
  ['services', 'wardrobes', 'rates', 'materialPerSqm', 'melamine'],
  ['services', 'wardrobes', 'rates', 'materialPerSqm', 'paintedMdf'],
  ['services', 'wardrobes', 'rates', 'materialPerSqm', 'texturedPvc'],
  ['services', 'wardrobes', 'rates', 'materialPerSqm', 'veneer'],
  ['services', 'wardrobes', 'rates', 'mirrorDoorPerSqm'],
  ['services', 'cnc', 'rates', 'cuttingPerSheet', 'mdf'],
  ['services', 'cnc', 'rates', 'cuttingPerSheet', 'acp'],
  ['services', 'cnc', 'rates', 'cuttingPerSheet', 'pvcFoam'],
  ['services', 'cnc', 'rates', 'engravingSetup'],
  ['services', 'furniture', 'startingPrices', 'officeDesk'],
  ['services', 'furniture', 'startingPrices', 'tvUnit'],
  ['services', 'furniture', 'startingPrices', 'diningTable6'],
  ['services', 'furniture', 'startingPrices', 'customBedFrame'],
  ['services', 'furniture', 'startingPrices', 'sofaSet'],
  ['services', 'furniture', 'startingPrices', 'storageUnit'],
  ['services', 'fitouts', 'commercialRatesPerSqm', 'essential'],
  ['services', 'fitouts', 'commercialRatesPerSqm', 'standard'],
  ['services', 'fitouts', 'commercialRatesPerSqm', 'premium'],
]

const KITCHEN_RATES = [
  ['baseCabinetPerLm', 'Base cabinets / lm'],
  ['wallCabinetPerLm', 'Wall cabinets / lm'],
  ['tallCabinetPerLm', 'Tall cabinets / lm'],
  ['graniteWorktopPerSqm', 'Granite worktop / m²'],
  ['quartzWorktopPerSqm', 'Quartz worktop / m²'],
  ['drawerUnit', 'Standard drawer unit'],
]

const WARDROBE_RATES = [
  ['materialPerSqm', 'melamine', 'Melamine / m²'],
  ['materialPerSqm', 'paintedMdf', 'Painted MDF / m²'],
  ['materialPerSqm', 'texturedPvc', 'Textured / PVC / m²'],
  ['materialPerSqm', 'veneer', 'Veneer / m²'],
]

const CNC_RATES = [
  ['cuttingPerSheet', 'mdf', 'MDF cutting / sheet'],
  ['cuttingPerSheet', 'acp', 'ACP cutting / sheet'],
  ['cuttingPerSheet', 'pvcFoam', 'PVC foam cutting / sheet'],
]

const FURNITURE_RATES = [
  ['officeDesk', 'Office desk'],
  ['tvUnit', 'TV unit'],
  ['diningTable6', 'Dining table, 6-seater'],
  ['customBedFrame', 'Custom bed frame'],
  ['sofaSet', 'Sofa set'],
  ['storageUnit', 'Storage unit'],
]

const FITOUT_RATES = [
  ['essential', 'Essential / m²'],
  ['standard', 'Standard / m²'],
  ['premium', 'Premium / m²'],
]

function AdminNumberField({
  id,
  label,
  value,
  onChange,
  suffix = 'KES',
  disabled = false,
  invalid = false,
}) {
  return (
    <div className="adm-field adm-ratefield">
      <label className="adm-label" htmlFor={id}>
        {label}
      </label>
      <div className={`adm-inputunit${suffix ? ' has-unit' : ''}${invalid ? ' is-invalid' : ''}`}>
        <input
          id={id}
          className="adm-input"
          type="text"
          inputMode="decimal"
          value={value ?? ''}
          onChange={(event) => onChange(event.target.value)}
          disabled={disabled}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? 'adm-pricing-errors' : undefined}
        />
        {suffix ? (
          <span className="adm-unit" aria-hidden="true">
            {suffix}
          </span>
        ) : null}
      </div>
    </div>
  )
}

function PricingSkeleton() {
  return (
    <div className="adm-page" aria-busy="true" aria-label="Loading pricing configuration">
      <div className="adm-pagehead">
        <div className="adm-pagehead__text">
          <Skeleton className="adm-skeleton--pill" />
          <Skeleton className="adm-skeleton--title" />
          <Skeleton className="adm-skeleton--line" />
        </div>
      </div>
      <div className="adm-pricing">
        <div className="adm-pricing__main">
          {[0, 1, 2, 3].map((item) => (
            <div className="adm-card adm-panel--skeleton" key={item}>
              <Skeleton className="adm-skeleton--label" />
              <Skeleton className="adm-skeleton--rows" />
            </div>
          ))}
        </div>
        <div className="adm-pricing__aside">
          <div className="adm-card adm-panel--skeleton">
            <Skeleton className="adm-skeleton--label" />
            <Skeleton className="adm-skeleton--rows" />
          </div>
        </div>
      </div>
      <span className="adm-sr-only" role="status">Loading pricing configuration…</span>
    </div>
  )
}

export default function PricingView({ onUnauthorized, canManage }) {
  const [active, setActive] = useState(null)
  const [versions, setVersions] = useState([])
  const [form, setForm] = useState(null)
  const [version, setVersion] = useState('')
  const [label, setLabel] = useState('')
  const [maxRatePercent, setMaxRatePercent] = useState('10')
  const [vatRatePercent, setVatRatePercent] = useState('16')
  const [baseline, setBaseline] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [details, setDetails] = useState([])
  const [success, setSuccess] = useState('')
  const [saving, setSaving] = useState(false)
  const [activatingId, setActivatingId] = useState(null)

  const applyPricing = useCallback((pricing) => {
    const activeVersion = pricing.active || null
    // The admin Edge Function returns the editable config under `config`.
    // Fall back to the flat shape for older responses.
    const activeConfig = activeVersion?.config ?? activeVersion
    const nextForm = activeConfig ? structuredClone(activeConfig) : null
    const nextMax = String(Math.round((activeConfig?.contingency?.maxRate ?? 0.1) * 100))
    const nextVat = String(Math.round((activeConfig?.vat?.rate ?? 0.16) * 100))

    setActive(activeVersion)
    setVersions(pricing.versions || [])
    setForm(nextForm)
    setMaxRatePercent(nextMax)
    setVatRatePercent(nextVat)
    setBaseline(
      nextForm
        ? JSON.stringify({ form: nextForm, maxRatePercent: nextMax, vatRatePercent: nextVat })
        : '',
    )
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const pricing = await adminRequest('/pricing')
      if (!pricing?.active) {
        throw new Error('No active pricing configuration is available.')
      }
      applyPricing(pricing)
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized()
        return
      }
      setError(err?.message || 'Could not load pricing configuration.')
    } finally {
      setLoading(false)
    }
  }, [applyPricing, onUnauthorized])

  useEffect(() => {
    load()
  }, [load])

  const snapshot = useMemo(
    () => (form ? JSON.stringify({ form, maxRatePercent, vatRatePercent }) : ''),
    [form, maxRatePercent, vatRatePercent],
  )
  const fieldsDirty = Boolean(baseline) && snapshot !== baseline
  const metaDirty = version.trim() !== '' || label.trim() !== ''
  const isDirty = Boolean(canManage && form) && (fieldsDirty || metaDirty)

  useEffect(() => {
    if (!isDirty) return undefined
    const onBeforeUnload = (event) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [isDirty])

  const lowerDetails = useMemo(
    () => (Array.isArray(details) ? details.map((item) => String(item).toLowerCase()) : []),
    [details],
  )
  const generalError = String(error || '').toLowerCase()
  const hasDetail = (...needles) =>
    needles.some((needle) =>
      lowerDetails.some((detail) => detail.includes(String(needle).toLowerCase())),
    )
  const hasFieldError = (...needles) =>
    hasDetail(...needles) ||
    (lowerDetails.length === 0 &&
      needles.some((needle) => generalError.includes(String(needle).toLowerCase())))
  const keyError = (key) =>
    lowerDetails.some((detail) => detail.includes(`· ${String(key).toLowerCase()}`))

  const versionError = hasFieldError('version', 'identifier')
  const labelError = hasFieldError('label') || versionError
  const vatRateError = hasDetail('vat rate')
  const maxRateError = hasDetail('contingency maximum')

  const clearValidation = () => {
    if (details.length) setDetails([])
    if (error) setError('')
    if (success) setSuccess('')
  }

  const clearMetaValidation = () => {
    if (details.length || /version|label|required/i.test(error || '')) {
      if (details.length) setDetails([])
      if (error) setError('')
    }
    if (success) setSuccess('')
  }

  const updateForm = (updater) => {
    clearValidation()
    setForm(updater)
  }

  const setRate = (path, value) => updateForm((prev) => setDeep(prev, path, value))

  const save = async (event) => {
    event.preventDefault()
    if (saving || !form || !canManage) return
    setSaving(true)
    setError('')
    setDetails([])
    setSuccess('')

    try {
      const config = structuredClone(form)
      for (const path of RATE_PATHS) {
        const raw = getDeep(config, path)
        setDeepInPlace(config, path, raw === '' || raw === null || raw === undefined ? 0 : Number(raw))
      }
      config.version = version.trim()
      config.status = 'UNAPPROVED'
      config.provisional = true
      config.currency = 'KES'
      config.contingency = {
        ...config.contingency,
        maxRate: Number(maxRatePercent) / 100,
      }
      config.vat = { ...config.vat, rate: Number(vatRatePercent) / 100 }

      const result = await adminRequest('/pricing', {
        method: 'POST',
        body: { config, label: label.trim() || 'Admin update' },
      })

      setSuccess(
        `Saved and activated pricing configuration ${result?.version || config.version}. Existing requests keep their original pricing snapshot.`,
      )
      setVersion('')
      setLabel('')
      await load()
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized()
        return
      }
      setError(err?.message || 'Could not save the pricing configuration.')
      if (err instanceof ApiError && Array.isArray(err.details)) setDetails(err.details)
    } finally {
      setSaving(false)
    }
  }

  const discardChanges = () => {
    if (!active || saving) return
    applyPricing({ active, versions })
    setVersion('')
    setLabel('')
    setError('')
    setDetails([])
    setSuccess('')
  }

  const activate = async (id, versionName) => {
    if (!canManage || activatingId || saving) return
    setError('')
    setSuccess('')
    setDetails([])
    setActivatingId(id)
    try {
      await adminRequest(`/pricing/${id}/activate`, { method: 'POST' })
      setSuccess(`Activated pricing configuration ${versionName} for new estimates and requests.`)
      await load()
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized()
        return
      }
      setError(err?.message || 'Could not activate that pricing version.')
    } finally {
      setActivatingId(null)
    }
  }

  if (loading && !form) {
    return <PricingSkeleton />
  }

  if (!form) {
    return (
      <div className="adm-page">
        <header className="adm-pagehead">
          <div className="adm-pagehead__text">
            <p className="adm-eyebrow">Settings</p>
            <h1>Pricing Configuration</h1>
          </div>
        </header>
        <Alert tone="error">
          <p><strong>Pricing configuration is unavailable.</strong></p>
          <p>{error || 'The pricing service did not return an active configuration.'}</p>
        </Alert>
        <div className="adm-panel__actionrow">
          <button type="button" className="adm-btn adm-btn--primary" onClick={load} disabled={loading}>
            <Icon name="refresh" size={15} />
            Try again
          </button>
        </div>
      </div>
    )
  }

  const disabled = !canManage

  return (
    <div className="adm-page">
      <header className="adm-pagehead">
        <div className="adm-pagehead__text">
          <p className="adm-eyebrow">Settings</p>
          <h1>Pricing Configuration</h1>
          <p className="adm-pagehead__lede">
            Maintain the provisional rates behind the Project Builder pricing engine. Saving creates
            a new version; historical quotations keep their original snapshot.
          </p>
        </div>
        <div className="adm-pagehead__actions">
          {canManage ? (
            isDirty ? (
              <span className="adm-statepill adm-statepill--dirty">
                <span className="adm-dirty__dot" aria-hidden="true" />
                Unsaved changes
              </span>
            ) : (
              <span className="adm-statepill adm-statepill--saved">
                <Icon name="check" size={13} />
                All changes saved
              </span>
            )
          ) : (
            <span className="adm-statepill">
              <Icon name="lock" size={13} />
              Read-only access
            </span>
          )}
        </div>
      </header>

      <form className="adm-pricing" onSubmit={save} noValidate>
        <div className="adm-pricing__main">
          <Alert tone="warning">
            <p>
              <strong>UNAPPROVED provisional rates.</strong> Every rate below is an internal
              mid-market assumption, not a confirmed Renocon price. VAT is disabled by default
              pending confirmation of Renocon’s tax registration and applicable treatment. Changes
              create a new pricing version; historical quotation requests keep their original
              snapshot.
            </p>
          </Alert>

          <div className="adm-pricing__feedback" id="adm-pricing-errors" aria-live="polite">
            {success ? (
              <Alert tone="success">
                <p>{success}</p>
              </Alert>
            ) : null}
            {error ? (
              <Alert tone="error">
                  <p><strong>{error}</strong></p>
                  {lowerDetails.length > 0 ? (
                    <ul className="adm-list adm-list--tight">
                      {details.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  ) : null}
                </Alert>
            ) : null}
            {!canManage ? (
              <Alert tone="info">
                <p>
                  Read-only pricing access. Only administrators can edit, save or activate pricing
                  configurations. The active configuration is shown below for reference.
                </p>
              </Alert>
            ) : null}
          </div>

          <section className="adm-card" aria-labelledby="adm-pricing-version-title">
            <div className="adm-card__head">
              <div>
                <h2 className="adm-card__title" id="adm-pricing-version-title">New version</h2>
                <p className="adm-card__hint">
                  Active version: <strong>{active?.version}</strong> ({active?.status}). Enter a new
                  unique version identifier to save changes. Versions cannot be edited in place so
                  historical snapshots stay intact.
                </p>
              </div>
            </div>
            <div className="adm-formgrid">
              <div className="adm-field">
                <label className="adm-label" htmlFor="pricing-version">
                  New version identifier
                </label>
                <input
                  id="pricing-version"
                  className={`adm-input${versionError ? ' is-invalid' : ''}`}
                  type="text"
                  value={version}
                  onChange={(event) => {
                    clearMetaValidation()
                    setVersion(event.target.value)
                  }}
                  placeholder="e.g. 2026.2-review"
                  maxLength={60}
                  disabled={disabled}
                  aria-invalid={versionError || undefined}
                  aria-describedby="pricing-version-hint"
                />
                <p className="adm-field__hint" id="pricing-version-hint">
                  Must be unique. Suggested pattern: year.sequence-note.
                </p>
              </div>
              <div className="adm-field">
                <label className="adm-label" htmlFor="pricing-label">
                  Change label
                </label>
                <input
                  id="pricing-label"
                  className={`adm-input${labelError ? ' is-invalid' : ''}`}
                  type="text"
                  value={label}
                  onChange={(event) => {
                    clearMetaValidation()
                    setLabel(event.target.value)
                  }}
                  placeholder="e.g. Adjusted after supplier review"
                  maxLength={160}
                  disabled={disabled}
                  aria-invalid={labelError || undefined}
                />
                <p className="adm-field__hint">
                  A short summary recorded against this version in the history.
                </p>
              </div>
            </div>
          </section>

          <section className="adm-card" aria-labelledby="adm-pricing-vat-title">
            <div className="adm-card__head">
              <div>
                <h2 className="adm-card__title" id="adm-pricing-vat-title">
                  VAT, contingency &amp; services
                </h2>
                <p className="adm-card__hint">
                  Applies across every service below. These switches feed directly into the public
                  pricing engine once saved.
                </p>
              </div>
            </div>

            <div className="adm-toggle-list">
              <label className={`adm-check${disabled ? ' is-disabled' : ''}`} htmlFor="pricing-vat-enabled">
                <input
                  id="pricing-vat-enabled"
                  className="adm-check__input"
                  type="checkbox"
                  checked={Boolean(form.vat?.enabled)}
                  disabled={disabled}
                  onChange={(event) =>
                    updateForm((prev) => setDeep(prev, ['vat', 'enabled'], event.target.checked))
                  }
                />
                <span className="adm-check__box" aria-hidden="true">
                  <Icon name="check" size={12} strokeWidth={2.4} />
                </span>
                <span className="adm-check__body">
                  <span className="adm-check__label">Apply VAT to estimates</span>
                  <span className="adm-check__desc">
                    Off by default. Only enable once Renocon’s tax registration and treatment are
                    confirmed.
                  </span>
                </span>
              </label>
            </div>

            <div className="adm-formgrid adm-formgrid--2">
              <AdminNumberField
                id="pricing-vat-rate"
                label="VAT rate"
                value={vatRatePercent}
                onChange={(value) => {
                  clearValidation()
                  setVatRatePercent(value)
                }}
                suffix="%"
                disabled={disabled}
                invalid={vatRateError}
              />
              <AdminNumberField
                id="pricing-contingency"
                label="Maximum contingency (incomplete specifications)"
                value={maxRatePercent}
                onChange={(value) => {
                  clearValidation()
                  setMaxRatePercent(value)
                }}
                suffix="%"
                disabled={disabled}
                invalid={maxRateError}
              />
            </div>

            <div className="adm-field">
              <label className="adm-label" htmlFor="pricing-contingency-note">
                Contingency explanation shown to customers
              </label>
              <textarea
                id="pricing-contingency-note"
                className="adm-input adm-textarea"
                rows={2}
                value={form.contingency?.explanation || ''}
                disabled={disabled}
                onChange={(event) =>
                  updateForm((prev) =>
                    setDeep(prev, ['contingency', 'explanation'], event.target.value),
                  )
                }
              />
            </div>

            <div className="adm-subsection">
              <p className="adm-subtitle">Services offered in the Project Builder</p>
              <div className="adm-enable-grid">
                {SERVICE_KEYS.map((key) => (
                  <label
                    key={key}
                    className={`adm-check adm-check--tile${disabled ? ' is-disabled' : ''}`}
                    htmlFor={`pricing-enable-${key}`}
                  >
                    <input
                      id={`pricing-enable-${key}`}
                      className="adm-check__input"
                      type="checkbox"
                      checked={form.services?.[key]?.enabled !== false}
                      disabled={disabled}
                      onChange={(event) =>
                        updateForm((prev) =>
                          setDeep(prev, ['services', key, 'enabled'], event.target.checked),
                        )
                      }
                    />
                    <span className="adm-check__box" aria-hidden="true">
                      <Icon name="check" size={12} strokeWidth={2.4} />
                    </span>
                    <span className="adm-check__body">
                      <span className="adm-check__label">{SERVICE_LABELS[key]}</span>
                    </span>
                  </label>
                ))}
              </div>
              <p className="adm-field__hint">
                Disabled services are not automatically priced; those requests are referred for
                manual quotation.
              </p>
            </div>
          </section>

          <section className="adm-card" aria-labelledby="adm-rates-kitchens">
            <div className="adm-card__head">
              <div>
                <h2 className="adm-card__title" id="adm-rates-kitchens">Kitchens · provisional rates</h2>
                <p className="adm-card__hint">All values in Kenyan shillings (KES).</p>
              </div>
              <span className="adm-chip">Provisional</span>
            </div>
            <div className="adm-rates-grid">
              {KITCHEN_RATES.map(([key, text]) => (
                <AdminNumberField
                  key={key}
                  id={`rate-kitchen-${key}`}
                  label={text}
                  value={getDeep(form, ['services', 'kitchens', 'rates', key])}
                  onChange={(value) => setRate(['services', 'kitchens', 'rates', key], value)}
                  disabled={disabled}
                  invalid={keyError(key)}
                />
              ))}
            </div>
          </section>

          <section className="adm-card" aria-labelledby="adm-rates-wardrobes">
            <div className="adm-card__head">
              <div>
                <h2 className="adm-card__title" id="adm-rates-wardrobes">Wardrobes · provisional rates</h2>
                <p className="adm-card__hint">Material rates per square metre, plus mirror doors.</p>
              </div>
              <span className="adm-chip">Provisional</span>
            </div>
            <div className="adm-rates-grid">
              {WARDROBE_RATES.map(([group, key, text]) => (
                <AdminNumberField
                  key={key}
                  id={`rate-wardrobe-${key}`}
                  label={text}
                  value={getDeep(form, ['services', 'wardrobes', 'rates', group, key])}
                  onChange={(value) => setRate(['services', 'wardrobes', 'rates', group, key], value)}
                  disabled={disabled}
                  invalid={keyError(key)}
                />
              ))}
              <AdminNumberField
                id="rate-wardrobe-mirror"
                label="Mirror doors / m² (additional)"
                value={getDeep(form, ['services', 'wardrobes', 'rates', 'mirrorDoorPerSqm'])}
                onChange={(value) => setRate(['services', 'wardrobes', 'rates', 'mirrorDoorPerSqm'], value)}
                disabled={disabled}
                invalid={keyError('mirrorDoorPerSqm')}
              />
            </div>
          </section>

          <section className="adm-card" aria-labelledby="adm-rates-cnc">
            <div className="adm-card__head">
              <div>
                <h2 className="adm-card__title" id="adm-rates-cnc">CNC services · provisional rates</h2>
                <p className="adm-card__hint">Cutting per sheet by material, plus engraving setup.</p>
              </div>
              <span className="adm-chip">Provisional</span>
            </div>
            <div className="adm-rates-grid">
              {CNC_RATES.map(([group, key, text]) => (
                <AdminNumberField
                  key={key}
                  id={`rate-cnc-${key}`}
                  label={text}
                  value={getDeep(form, ['services', 'cnc', 'rates', group, key])}
                  onChange={(value) => setRate(['services', 'cnc', 'rates', group, key], value)}
                  disabled={disabled}
                  invalid={keyError(key)}
                />
              ))}
              <AdminNumberField
                id="rate-cnc-engraving"
                label="Engraving setup"
                value={getDeep(form, ['services', 'cnc', 'rates', 'engravingSetup'])}
                onChange={(value) => setRate(['services', 'cnc', 'rates', 'engravingSetup'], value)}
                disabled={disabled}
                invalid={keyError('engravingSetup')}
              />
            </div>
            <p className="adm-fineprint">
              Complex 3D carving and custom work are always referred for manual quotation.
            </p>
          </section>

          <section className="adm-card" aria-labelledby="adm-rates-furniture">
            <div className="adm-card__head">
              <div>
                <h2 className="adm-card__title" id="adm-rates-furniture">
                  Furniture · indicative starting prices
                </h2>
                <p className="adm-card__hint">Starting prices only, with no multipliers applied.</p>
              </div>
              <span className="adm-chip">Indicative</span>
            </div>
            <div className="adm-rates-grid">
              {FURNITURE_RATES.map(([key, text]) => (
                <AdminNumberField
                  key={key}
                  id={`rate-furniture-${key}`}
                  label={text}
                  value={getDeep(form, ['services', 'furniture', 'startingPrices', key])}
                  onChange={(value) => setRate(['services', 'furniture', 'startingPrices', key], value)}
                  disabled={disabled}
                  invalid={keyError(key)}
                />
              ))}
            </div>
            <p className="adm-fineprint">
              Starting prices only. No material, dimension or complexity multipliers are applied.
            </p>
          </section>

          <section className="adm-card" aria-labelledby="adm-rates-fitouts">
            <div className="adm-card__head">
              <div>
                <h2 className="adm-card__title" id="adm-rates-fitouts">
                  Commercial fit-outs · provisional rates
                </h2>
                <p className="adm-card__hint">Commercial rates per square metre by finish level.</p>
              </div>
              <span className="adm-chip">Provisional</span>
            </div>
            <div className="adm-rates-grid">
              {FITOUT_RATES.map(([key, text]) => (
                <AdminNumberField
                  key={key}
                  id={`rate-fitout-${key}`}
                  label={text}
                  value={getDeep(form, ['services', 'fitouts', 'commercialRatesPerSqm', key])}
                  onChange={(value) =>
                    setRate(['services', 'fitouts', 'commercialRatesPerSqm', key], value)
                  }
                  disabled={disabled}
                  invalid={keyError(key)}
                />
              ))}
            </div>
            <p className="adm-fineprint">
              Commercial rates are never applied to residential fit-outs. No residential rates are
              configured; residential fit-outs require a separate pricing model and are currently
              referred for manual assessment.
            </p>
          </section>
        </div>

        <aside className="adm-pricing__aside" aria-label="Active version, save actions and version history">
          <section className="adm-card adm-activecard">
            <div className="adm-activecard__top">
              <span className="adm-card__kicker">Active version</span>
              <span className="adm-statuspill adm-statuspill--active">
                <span className="adm-statuspill__dot" aria-hidden="true" />
                Live
              </span>
            </div>
            <p className="adm-activecard__version">{active?.version || '—'}</p>
            <p className="adm-activecard__label">{active?.label || 'No change label'}</p>
            <dl className="adm-activecard__meta">
              <div>
                <dt>Status</dt>
                <dd>{active?.status || '—'}</dd>
              </div>
              <div>
                <dt>Created</dt>
                <dd>{formatDate(active?.createdAt)}</dd>
              </div>
              <div>
                <dt>By</dt>
                <dd>{active?.createdBy || 'system'}</dd>
              </div>
            </dl>
            <p className="adm-activecard__note">
              New estimates and requests use this configuration. Existing requests keep the pricing
              snapshot captured when they were submitted.
            </p>
          </section>

          {canManage ? (
            <section className="adm-card adm-actioncard">
              <div className="adm-actioncard__state" aria-live="polite">
                {isDirty ? (
                  <span className="adm-dirty">
                    <span className="adm-dirty__dot" aria-hidden="true" />
                    Unsaved changes
                  </span>
                ) : (
                  <span className="adm-saved">
                    <Icon name="check" size={13} />
                    No unsaved changes
                  </span>
                )}
              </div>
              <button type="submit" className="adm-btn adm-btn--primary adm-btn--block" disabled={saving}>
                {saving ? (
                  <>
                    <Spinner size={14} />
                    Saving version…
                  </>
                ) : (
                  <>
                    <Icon name="check" size={15} />
                    Save as new version
                  </>
                )}
              </button>
              <button
                type="button"
                className="adm-btn adm-btn--ghost adm-btn--block"
                onClick={discardChanges}
                disabled={saving || !isDirty}
              >
                Discard unsaved changes
              </button>
              <p className="adm-actioncard__hint">
                Saving validates the configuration, creates a new version and activates it for new
                estimates. Earlier versions remain in the history below.
              </p>
            </section>
          ) : (
            <section className="adm-card adm-actioncard adm-actioncard--readonly">
              <span className="adm-actioncard__lock" aria-hidden="true">
                <Icon name="lock" size={17} />
              </span>
              <p>Read-only access. Only administrators can save new versions or activate them.</p>
            </section>
          )}

          <section className="adm-card adm-versions" aria-labelledby="adm-versions-title">
            <div className="adm-card__head">
              <div>
                <h2 className="adm-card__title" id="adm-versions-title">Version history</h2>
                <p className="adm-card__hint">Every saved configuration, newest first.</p>
              </div>
              <span className="adm-count">{versions.length}</span>
            </div>

            {versions.length === 0 ? (
              <p className="adm-note">No pricing versions recorded.</p>
            ) : (
              <ul className="adm-versions__list">
                {versions.map((item) => (
                  <li key={item.id} className={`adm-version${item.isActive ? ' is-active' : ''}`}>
                    <div className="adm-version__top">
                      <span className="adm-version__name">{item.version}</span>
                      {item.isActive ? (
                        <span className="adm-statuspill adm-statuspill--active">
                          <span className="adm-statuspill__dot" aria-hidden="true" />
                          Active
                        </span>
                      ) : null}
                    </div>
                    <p className="adm-version__label">{item.label || 'No change label'}</p>
                    <p className="adm-version__meta">
                      {item.status} · {formatDate(item.createdAt)}
                      {item.createdBy ? ` · ${item.createdBy}` : ''}
                    </p>
                    {!item.isActive && canManage ? (
                      <button
                        type="button"
                        className="adm-btn adm-btn--ghost adm-btn--sm adm-btn--block"
                        onClick={() => activate(item.id, item.version)}
                        disabled={activatingId === item.id || saving}
                      >
                        {activatingId === item.id ? (
                          <>
                            <Spinner size={13} />
                            Activating…
                          </>
                        ) : (
                          'Activate this version'
                        )}
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </form>
    </div>
  )
}
