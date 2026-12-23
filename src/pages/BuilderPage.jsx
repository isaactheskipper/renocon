import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { HOME_PATH, quoteRefPath } from '../data/content'
import { DEFAULT_PRICING_CONFIG } from '../../shared/pricing-config.js'
import {
  SERVICE_KEYS,
  SERVICE_LABELS,
  createInitialBuilderState,
} from '../../shared/builder-schema.js'
import {
  validateCustomer,
  validateProjectDetails,
  validateServiceConfig,
} from '../../shared/builder-validation.js'
import { calculateEstimate } from '../../shared/pricing-engine.js'
import { describeProjectType } from '../../shared/builder-summary.js'
import {
  ApiError,
  clearDraft,
  fetchBuilderConfig,
  loadDraft,
  saveDraft,
  storeConfirmation,
  submitQuotation,
} from '../lib/builderApi'
import PreviewPanel, { MobileEstimateBar } from '../components/builder/PreviewPanel'
import StepType from '../components/builder/StepType'
import StepServices from '../components/builder/StepServices'
import StepConfigure from '../components/builder/StepConfigure'
import StepDetails from '../components/builder/StepDetails'
import StepReview from '../components/builder/StepReview'

const STEP_META = {
  1: { label: 'Project type', heading: 'What are you looking to create?' },
  2: { label: 'Service selection', heading: 'What would you like us to create?' },
  3: { label: 'Service configuration', heading: 'Configure your services.' },
  4: { label: 'Project details', heading: 'Tell us about the project.' },
  5: { label: 'Review & request', heading: 'Review and request your quotation.' },
}

const clampStep = (value) => (value >= 1 && value <= 5 ? value : 1)

function mergeDraftState(saved) {
  const base = createInitialBuilderState()
  if (!saved || typeof saved !== 'object') return base

  const configs = { ...base.configs }
  for (const key of SERVICE_KEYS) {
    const baseCfg = base.configs[key]
    const savedCfg = saved.configs?.[key]
    if (!savedCfg || typeof savedCfg !== 'object') continue
    const merged = { ...baseCfg, ...savedCfg }
    if ('simple' in baseCfg) merged.simple = { ...baseCfg.simple, ...(savedCfg.simple || {}) }
    if ('advanced' in baseCfg) {
      merged.advanced = { ...baseCfg.advanced, ...(savedCfg.advanced || {}) }
      if (Array.isArray(baseCfg.advanced?.sections)) {
        merged.advanced.sections = Array.isArray(savedCfg.advanced?.sections) && savedCfg.advanced.sections.length
          ? savedCfg.advanced.sections.map((section) => ({ width: '', height: '', ...section }))
          : baseCfg.advanced.sections
      }
    }
    configs[key] = merged
  }

  const services = Array.isArray(saved.services)
    ? [...new Set(saved.services.filter((key) => SERVICE_KEYS.includes(key)))]
    : []

  const attachments = Array.isArray(saved.attachments)
    ? saved.attachments
        // In-flight uploads cannot survive a reload; keep only stored files.
        .filter((item) => item && item.uid && item.status === 'done' && item.id && item.token)
        .map((item) => ({ ...item, previewUrl: '' }))
    : []

  return {
    ...base,
    projectType: ['residential', 'commercial'].includes(saved.projectType) ? saved.projectType : '',
    services,
    configs,
    details: { ...base.details, ...(saved.details || {}) },
    customer: { ...base.customer, ...(saved.customer || {}) },
    attachments,
  }
}

function stateForDraft(state) {
  return {
    ...state,
    attachments: state.attachments
      .filter((item) => item.status === 'done' && item.id && item.token)
      .map(({ previewUrl, ...rest }) => rest),
  }
}

function initialStepFor(draft, state) {
  if (!draft) return 1
  const requested = clampStep(Number(draft.step) || 1)
  if (requested >= 2 && !state.projectType) return 1
  if (requested >= 3 && state.services.length === 0) return 2
  return requested
}

export default function BuilderPage({ onRoute }) {
  const [initial] = useState(() => {
    const draft = loadDraft()
    const state = mergeDraftState(draft?.state)
    return {
      draft,
      state,
      step: initialStepFor(draft, state),
      activeService: typeof draft?.activeService === 'string' ? draft.activeService : '',
    }
  })

  const [state, setState] = useState(initial.state)
  const [step, setStep] = useState(initial.step)
  const [activeService, setActiveService] = useState(initial.activeService)
  const [pricing, setPricing] = useState(DEFAULT_PRICING_CONFIG)
  const [limits, setLimits] = useState({ maxFiles: 8, maxFileSizeMb: 10 })
  const [configStatus, setConfigStatus] = useState('loading')
  const [restoredNotice, setRestoredNotice] = useState(Boolean(initial.draft))
  const [touchedServices, setTouchedServices] = useState({})
  const [touchedDetails, setTouchedDetails] = useState(false)
  const [estimateOpen, setEstimateOpen] = useState(false)
  const [submitState, setSubmitState] = useState('idle')
  const [submitError, setSubmitError] = useState('')
  const [submitFieldErrors, setSubmitFieldErrors] = useState(null)

  const mainRef = useRef(null)
  const headingRef = useRef(null)
  const submitErrorRef = useRef(null)

  const loadConfig = useCallback(() => {
    setConfigStatus('loading')
    fetchBuilderConfig()
      .then((data) => {
        if (data?.pricing) setPricing(data.pricing)
        if (data?.limits) setLimits(data.limits)
        setConfigStatus('ready')
      })
      .catch(() => setConfigStatus('error'))
  }, [])

  useEffect(() => {
    loadConfig()
  }, [loadConfig])

  // Persist progress within the active browser session (no server draft).
  useEffect(() => {
    saveDraft({ state: stateForDraft(state), step, activeService })
  }, [state, step, activeService])

  useEffect(() => {
    if (!estimateOpen) return undefined
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setEstimateOpen(false)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [estimateOpen])

  const { services, configs } = state
  const resolvedActiveService = services.includes(activeService) ? activeService : services[0] || ''

  const estimate = useMemo(
    () => calculateEstimate({ services, configs }, pricing),
    [services, configs, pricing],
  )

  const errorsByService = useMemo(() => {
    const map = {}
    for (const key of services) {
      map[key] = validateServiceConfig(key, configs[key])
    }
    return map
  }, [services, configs])

  const invalidServiceKeys = services.filter((key) => Object.keys(errorsByService[key] || {}).length > 0)
  const detailErrors = useMemo(() => validateProjectDetails(state.details), [state.details])
  const customerErrors = useMemo(() => validateCustomer(state.customer), [state.customer])
  const uploadsPending = state.attachments.some((item) => item.status === 'uploading')
  const uploadsFailed = state.attachments.some((item) => item.status === 'error')

  const missing = []
  if (step === 1 && !state.projectType) missing.push('Choose Residential or Commercial to continue.')
  if (step === 2 && services.length === 0) missing.push('Select at least one service to continue.')
  if (step === 3) {
    if (services.length === 0) missing.push('Select at least one service first.')
    for (const key of invalidServiceKeys) {
      missing.push(`Complete the ${SERVICE_LABELS[key]} details to continue.`)
    }
  }
  if (step === 4) {
    for (const message of Object.values(detailErrors)) missing.push(message)
    for (const message of Object.values(customerErrors)) missing.push(message)
    if (uploadsPending) missing.push('Wait for uploads to finish before continuing.')
    if (uploadsFailed) missing.push('Retry or remove failed uploads before continuing.')
  }

  const canAdvance = missing.length === 0 && submitState !== 'submitting'

  const scrollToTop = () => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    mainRef.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
    headingRef.current?.focus({ preventScroll: true })
  }

  const goToStep = (next) => {
    const target = clampStep(next)
    setStep(target)
    setEstimateOpen(false)
    if (target === 3) {
      setActiveService((current) => (services.includes(current) ? current : services[0] || ''))
    }
    window.requestAnimationFrame(scrollToTop)
  }

  const handleContinue = () => {
    if (submitState === 'submitting' || step >= 5) return
    if (!canAdvance) {
      // Surface every outstanding issue for the current step and move focus
      // to the first service or form block that needs attention.
      if (step === 3) {
        setTouchedServices(Object.fromEntries(services.map((key) => [key, true])))
        window.requestAnimationFrame(() => {
          const firstInvalid = invalidServiceKeys[0]
          if (firstInvalid && firstInvalid !== resolvedActiveService) {
            setActiveService(firstInvalid)
            window.requestAnimationFrame(() => document.getElementById(`svc-tab-${firstInvalid}`)?.focus())
          } else {
            document.querySelector('.svc-panel .bf-error, .svc-panel [aria-invalid="true"]')?.focus?.()
          }
        })
      }
      if (step === 4) setTouchedDetails(true)
      mainRef.current?.querySelector('.wizard-nav__missing')?.scrollIntoView({
        block: 'center',
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      })
      return
    }
    goToStep(step + 1)
  }

  const handleBack = () => {
    if (submitState === 'submitting' || step <= 1) return
    goToStep(step - 1)
  }

  const setProjectType = (projectType) => {
    setState((prev) => ({ ...prev, projectType }))
  }

  const toggleService = (key, checked) => {
    setState((prev) => {
      const nextServices = checked
        ? [...new Set([...prev.services, key])]
        : prev.services.filter((item) => item !== key)
      return { ...prev, services: nextServices }
    })
    setActiveService((current) => {
      if (checked) return current || key
      return current === key ? '' : current
    })
  }

  const selectService = (key) => {
    setActiveService(key)
    setEstimateOpen(false)
  }

  const updateConfig = (serviceKey, patch) => {
    setState((prev) => ({
      ...prev,
      configs: {
        ...prev.configs,
        [serviceKey]: { ...prev.configs[serviceKey], ...patch },
      },
    }))
    setTouchedServices((prev) => (prev[serviceKey] ? prev : { ...prev, [serviceKey]: true }))
  }

  const changeDetails = (patch) => {
    setState((prev) => ({ ...prev, details: { ...prev.details, ...patch } }))
    setTouchedDetails(true)
  }

  const changeCustomer = (patch) => {
    setState((prev) => ({ ...prev, customer: { ...prev.customer, ...patch } }))
    setTouchedDetails(true)
  }

  const changeAttachments = (attachments) => {
    setState((prev) => ({ ...prev, attachments }))
    setTouchedDetails(true)
  }

  const handleSubmit = async () => {
    if (submitState === 'submitting' || uploadsPending) return
    setSubmitState('submitting')
    setSubmitError('')
    setSubmitFieldErrors(null)

    const payload = {
      projectType: state.projectType,
      services,
      configs,
      details: state.details,
      customer: state.customer,
      attachments: state.attachments
        .filter((item) => item.status === 'done' && item.id && item.token)
        .map((item) => ({ id: item.id, token: item.token })),
      pricingVersion: pricing.version,
    }

    try {
      const result = await submitQuotation(payload)
      storeConfirmation(result.reference, result)
      clearDraft()
      window.history.pushState({ renoconQuote: result.reference }, '', quoteRefPath(result.reference))
      onRoute({ name: 'quote', reference: result.reference })
    } catch (error) {
      setSubmitState('error')
      setSubmitError(
        error?.message || 'Your quotation request could not be submitted. Please try again.',
      )
      if (error instanceof ApiError && error.fieldErrors) {
        setSubmitFieldErrors(error.fieldErrors)
        const keys = Object.keys(error.fieldErrors)
        if (keys.some((key) => key.startsWith('configs.'))) {
          setTouchedServices(Object.fromEntries(services.map((key) => [key, true])))
        }
        if (keys.some((key) => key.startsWith('details.') || key.startsWith('customer.'))) {
          setTouchedDetails(true)
        }
      }
      window.requestAnimationFrame(() => {
        submitErrorRef.current?.focus()
        submitErrorRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
      })
    }
  }

  const completed = []
  for (let index = 1; index < step; index += 1) {
    if (index === 1) {
      completed.push({
        step: 1,
        label: 'Project type',
        value: state.projectType ? describeProjectType(state.projectType) : 'Not selected',
      })
    } else if (index === 2) {
      completed.push({
        step: 2,
        label: 'Service selection',
        value: services.map((key) => SERVICE_LABELS[key]).join(', ') || 'None selected',
      })
    } else if (index === 3) {
      completed.push({
        step: 3,
        label: 'Service configuration',
        value: `${services.length - invalidServiceKeys.length} of ${services.length} configured`,
      })
    } else if (index === 4) {
      completed.push({
        step: 4,
        label: 'Project details',
        value: state.details.location
          ? `${state.details.location}${state.details.address ? ` — ${state.details.address}` : ''}`
          : 'Not provided',
      })
    }
  }

  const meta = STEP_META[step]
  const stepErrorsForForm =
    step === 4 && touchedDetails
      ? {
          ...Object.fromEntries(Object.entries(detailErrors).map(([key, message]) => [`details.${key}`, message])),
          ...Object.fromEntries(Object.entries(customerErrors).map(([key, message]) => [`customer.${key}`, message])),
        }
      : {}

  return (
    <div className="builder">
      <header className="builder__top">
        <a className="builder__brand" href={HOME_PATH} aria-label="Renocon Ltd — home">
          <span className="brand-wordmark" aria-hidden="true">
            <span className="brand-wordmark__name">Renocon</span>
            <span className="brand-wordmark__sub">Interiors &amp; Joinery</span>
          </span>
        </a>
        <p className="builder__top-title">Project Builder</p>
        <a className="builder__exit" href={HOME_PATH}>
          <span aria-hidden="true">←</span> Back to website
        </a>
      </header>

      {configStatus === 'error' ? (
        <div className="builder__banner" role="alert">
          <p>
            We could not reach the Renocon server to refresh live pricing. You can keep configuring,
            but submitting may fail until the connection is restored.
          </p>
          <button type="button" className="text-btn" onClick={loadConfig}>
            Retry
          </button>
        </div>
      ) : null}

      <div className="builder__grid">
        <main className="builder__main" id="builder-main" ref={mainRef} tabIndex={-1}>
          <header className="wizard-head">
            <div className="wizard-head__top">
              <p className="wizard-head__eyebrow">Project Builder</p>
              <p className="wizard-head__step">
                Step {step} <span aria-hidden="true">/</span> 5
              </p>
            </div>
            <h1 className="wizard-head__title" ref={headingRef} tabIndex={-1}>
              {meta.heading}
            </h1>
            <div
              className="wizard-progress"
              role="progressbar"
              aria-label="Project Builder progress"
              aria-valuemin={1}
              aria-valuemax={5}
              aria-valuenow={step}
              aria-valuetext={`Step ${step} of 5 — ${meta.label}`}
            >
              <span style={{ width: `${(step / 5) * 100}%` }} />
            </div>

            {restoredNotice ? (
              <p className="wizard-restored" role="status">
                <span>Progress restored from this session.</span>
                <button type="button" className="text-btn" onClick={() => setRestoredNotice(false)}>
                  Dismiss
                </button>
              </p>
            ) : null}

            {completed.length > 0 ? (
              <ul className="wizard-summary" aria-label="Completed steps">
                {completed.map((item) => (
                  <li key={item.step}>
                    <span className="wizard-summary__label">{item.label}</span>
                    <span className="wizard-summary__value">{item.value}</span>
                    <button
                      type="button"
                      className="wizard-summary__edit"
                      onClick={() => goToStep(item.step)}
                      disabled={submitState === 'submitting'}
                    >
                      Edit<span className="sr-only"> {item.label}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </header>

          {step === 1 ? (
            <StepType projectType={state.projectType} onChange={setProjectType} />
          ) : null}

          {step === 2 ? (
            <StepServices services={services} onToggle={toggleService} />
          ) : null}

          {step === 3 ? (
            <StepConfigure
              services={services}
              activeService={resolvedActiveService}
              configs={configs}
              errorsByService={Object.fromEntries(
                services.map((key) => [key, touchedServices[key] ? errorsByService[key] : {}]),
              )}
              estimate={estimate}
              onSelectService={selectService}
              onUpdateConfig={updateConfig}
              hasErrors={invalidServiceKeys.length > 0}
            />
          ) : null}

          {step === 4 ? (
            <StepDetails
              details={state.details}
              customer={state.customer}
              attachments={state.attachments}
              errors={stepErrorsForForm}
              limits={limits}
              projectType={state.projectType}
              onChangeDetails={changeDetails}
              onChangeCustomer={changeCustomer}
              onChangeAttachments={changeAttachments}
            />
          ) : null}

          {step === 5 ? (
            <StepReview
              state={state}
              estimate={estimate}
              attachments={state.attachments}
              onEdit={goToStep}
              onSubmit={handleSubmit}
              submitting={submitState === 'submitting'}
              submitError={submitError}
              submitFieldErrors={submitFieldErrors}
              uploadsPending={uploadsPending}
              errorRef={submitErrorRef}
            />
          ) : null}

          <nav className="wizard-nav" aria-label="Wizard navigation">
            {step > 1 ? (
              <button
                type="button"
                className="btn btn--ghost wizard-nav__back"
                onClick={handleBack}
                disabled={submitState === 'submitting'}
              >
                <span aria-hidden="true">←</span> Back
              </button>
            ) : (
              <a className="btn btn--ghost wizard-nav__back" href={HOME_PATH}>
                <span aria-hidden="true">←</span> Back to website
              </a>
            )}

            {step < 5 ? (
              <div className="wizard-nav__next">
                {missing.length > 0 ? (
                  <ul className="wizard-nav__missing" aria-live="polite">
                    {missing.slice(0, 4).map((message) => (
                      <li key={message}>{message}</li>
                    ))}
                  </ul>
                ) : null}
                <button
                  type="button"
                  className="btn btn--primary wizard-nav__continue"
                  onClick={handleContinue}
                  disabled={submitState === 'submitting'}
                  aria-disabled={!canAdvance}
                >
                  {step === 4 ? 'Review project' : 'Continue'}
                  <span aria-hidden="true"> →</span>
                </button>
              </div>
            ) : (
              <p className="wizard-nav__submit-hint">Review the summary above, then request your quotation.</p>
            )}
          </nav>
        </main>

        <PreviewPanel
          step={step}
          state={state}
          activeService={resolvedActiveService}
          estimate={estimate}
        />
      </div>

      <MobileEstimateBar
        estimate={estimate}
        open={estimateOpen}
        onToggle={() => setEstimateOpen((open) => !open)}
        hasServices={services.length > 0}
      />
    </div>
  )
}
