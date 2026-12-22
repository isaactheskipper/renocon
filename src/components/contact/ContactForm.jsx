import { useEffect, useRef, useState } from 'react'
import ArrowIcon from '../ArrowIcon'
import {
  BUDGET_OPTIONS,
  CONTACT_DETAILS,
  SERVICE_OPTIONS,
  contactEndpoint,
  whatsappNumber,
  whatsappDisplay,
  whatsappHref,
} from '../../data/contact'
import {
  FIELD_ORDER,
  buildEnquiryPayload,
  buildEnquiryText,
  buildMailtoUrl,
  buildWhatsAppUrl,
  validateEnquiry,
} from '../../lib/enquiry'

const INITIAL_VALUES = {
  name: '',
  email: '',
  phone: '',
  service: '',
  budget: '',
  location: '',
  message: '',
}

const VALIDATION_OPTIONS = {
  serviceOptions: SERVICE_OPTIONS,
  budgetOptions: BUDGET_OPTIONS,
}

const FIELD_LABELS = {
  name: 'Full name',
  email: 'Email',
  phone: 'Phone',
  service: 'Service required',
  budget: 'Estimated budget',
  location: 'Project location',
  message: 'Project details',
}

// Mobile-only step-by-step wizard. The breakpoint matches the existing
// responsive design: 640px is where .contact-fields already collapses to a
// single column, so phones get the wizard while tablets (641px+) keep the
// full two-column form. The wizard is rendered from React state, not CSS, so
// the desktop DOM stays byte-identical.
const MOBILE_QUERY = '(max-width: 640px)'

const STEPS = [
  {
    id: 'details',
    title: 'Your details',
    copy: 'How we can reach you about the project.',
    fields: ['name', 'email', 'phone'],
  },
  {
    id: 'project',
    title: 'Your project',
    copy: 'What you need made or fitted, and roughly where.',
    fields: ['service', 'budget', 'location'],
  },
  {
    id: 'brief',
    title: 'Project brief',
    copy: 'The last step — describe the work and send your enquiry.',
    fields: ['message'],
  },
]

function useIsMobile() {
  const [isMobile, setIsMobile] = useState(
    () => typeof window !== 'undefined' && window.matchMedia(MOBILE_QUERY).matches,
  )

  useEffect(() => {
    const mql = window.matchMedia(MOBILE_QUERY)
    const onChange = (event) => setIsMobile(event.matches)
    mql.addEventListener('change', onChange)
    setIsMobile(mql.matches)
    return () => mql.removeEventListener('change', onChange)
  }, [])

  return isMobile
}

function WhatsAppGlyph() {
  return (
    <svg
      className="contact-whatsapp__icon"
      viewBox="0 0 20 20"
      width="15"
      height="15"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M10 2.75a7.1 7.1 0 0 0-6.12 10.7L3.1 17l3.7-.74A7.1 7.1 0 1 0 10 2.75Z" />
      <path d="M7.3 6.8c.18-.3.48-.27.66.02l.55.9c.14.23.1.44-.08.64l-.3.32c.52 1.08 1.36 1.92 2.44 2.44l.32-.3c.2-.18.4-.22.64-.08l.9.55c.3.18.32.48.02.66-.5.32-1.16.45-1.8.2-1.83-.72-3.3-2.18-4.02-4.02-.25-.64-.12-1.3.2-1.8Z" />
    </svg>
  )
}

// Contact page — Section 02: enquiry form.
// Charcoal editorial rail + inset cream form sheet. Email either posts to an
// optional VITE_CONTACT_ENDPOINT or opens a prefilled mailto draft; WhatsApp
// opens a prefilled wa.me chat. Neither fallback ever claims a message was sent.
// On mobile (≤640px) the same form is presented as a three-step wizard; the
// fields, validation and submission behaviour are shared with the desktop
// full-form layout.
export default function ContactForm() {
  const [values, setValues] = useState(INITIAL_VALUES)
  const [errors, setErrors] = useState({})
  const [status, setStatus] = useState('idle')
  const [mailtoFallbackUrl, setMailtoFallbackUrl] = useState('')
  const [whatsappFallbackUrl, setWhatsappFallbackUrl] = useState('')
  const [copyState, setCopyState] = useState('idle')
  const [honeypot, setHoneypot] = useState('')
  const [step, setStep] = useState(0)
  const [direction, setDirection] = useState('forward')

  const isMobile = useIsMobile()

  const errorSummaryRef = useRef(null)
  const successRef = useRef(null)
  const focusSummaryRef = useRef(false)
  const busyRef = useRef(false)
  const actionLockRef = useRef(0)
  const abortRef = useRef(null)
  const mountedRef = useRef(true)
  const sheetRef = useRef(null)
  const stepTitleRef = useRef(null)
  const prevStepRef = useRef(step)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      abortRef.current?.abort()
    }
  }, [])

  useEffect(() => {
    if (focusSummaryRef.current && Object.keys(errors).length > 0) {
      focusSummaryRef.current = false
      errorSummaryRef.current?.focus()
    }
  }, [errors])

  useEffect(() => {
    if (status === 'success') successRef.current?.focus()
  }, [status])

  // On each new mobile step, move focus to the step title (screen-reader
  // announcement) and bring the top of the form sheet into view — but only if
  // it has scrolled above the sticky header, so the page never jumps around.
  useEffect(() => {
    const previous = prevStepRef.current
    prevStepRef.current = step
    if (previous === step || !isMobile) return

    stepTitleRef.current?.focus({ preventScroll: true })

    const sheet = sheetRef.current
    if (!sheet) return
    const header = document.querySelector('.site-header')
    const headerHeight = header ? header.getBoundingClientRect().height : 0
    const offset = headerHeight + 18
    const top = sheet.getBoundingClientRect().top
    if (top < offset) {
      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      window.scrollTo({
        top: window.scrollY + top - offset,
        behavior: reduceMotion ? 'auto' : 'smooth',
      })
    }
  }, [step, isMobile])

  const [phoneOne, phoneTwo] = CONTACT_DETAILS.phones

  const describedBy = (field, ...extra) => {
    const ids = [...extra, errors[field] ? `enquiry-${field}-error` : ''].filter(Boolean)
    return ids.length ? ids.join(' ') : undefined
  }

  const handleChange = (event) => {
    const { name, value } = event.target
    setValues((current) => ({ ...current, [name]: value }))

    if (errors[name]) {
      setErrors((current) => {
        const next = { ...current }
        delete next[name]
        return next
      })
    }

    if (['error', 'email-draft', 'whatsapp', 'whatsapp-unavailable'].includes(status)) {
      setStatus('idle')
      setWhatsappFallbackUrl('')
      setMailtoFallbackUrl('')
    }

    if (copyState !== 'idle') setCopyState('idle')
  }

  const handleBlur = (field) => {
    // Validate a field on blur when it has been filled in or is already showing
    // an error. Empty untouched fields stay quiet until submit.
    if (!errors[field] && !String(values[field] ?? '').trim()) return
    const next = validateEnquiry(values, VALIDATION_OPTIONS)
    setErrors((current) => {
      const updated = { ...current }
      if (next[field]) updated[field] = next[field]
      else delete updated[field]
      return updated
    })
  }

  const showValidationErrors = (nextErrors) => {
    if (Object.keys(nextErrors).length > 0) focusSummaryRef.current = true
    setErrors(nextErrors)
  }

  const handleSummaryLink = (event, field) => {
    event.preventDefault()
    const element = document.getElementById(`enquiry-${field}`)
    if (!element) return
    element.focus({ preventScroll: true })
    element.scrollIntoView({ block: 'center' })
  }

  const openMailtoDraft = () => {
    const url = buildMailtoUrl(values, CONTACT_DETAILS.email)
    setMailtoFallbackUrl(url)
    setStatus('email-draft')
    window.location.href = url
  }

  const submitToEndpoint = async () => {
    busyRef.current = true
    setStatus('submitting')
    const controller = new AbortController()
    abortRef.current = controller
    const timeoutId = window.setTimeout(() => controller.abort(), 15000)

    try {
      const response = await fetch(contactEndpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(buildEnquiryPayload(values)),
        credentials: 'omit',
        signal: controller.signal,
      })

      if (!response.ok) throw new Error('Request failed')
      if (!mountedRef.current) return
      setMailtoFallbackUrl(buildMailtoUrl(values, CONTACT_DETAILS.email))
      setStatus('success')
    } catch {
      if (!mountedRef.current) return
      setMailtoFallbackUrl(buildMailtoUrl(values, CONTACT_DETAILS.email))
      setStatus('error')
    } finally {
      window.clearTimeout(timeoutId)
      if (abortRef.current === controller) abortRef.current = null
      busyRef.current = false
    }
  }

  // Wizard navigation. Values are never cleared between steps; going back and
  // forward keeps everything the visitor typed.
  const goNext = () => {
    const allErrors = validateEnquiry(values, VALIDATION_OPTIONS)
    const stepErrors = {}
    for (const field of STEPS[step].fields) {
      if (allErrors[field]) stepErrors[field] = allErrors[field]
    }
    showValidationErrors(stepErrors)
    if (Object.keys(stepErrors).length > 0) return
    setDirection('forward')
    setStep((current) => Math.min(current + 1, STEPS.length - 1))
  }

  const goBack = () => {
    setDirection('back')
    setStep((current) => Math.max(current - 1, 0))
  }

  const handleSubmit = (event) => {
    event.preventDefault()
    if (busyRef.current) return
    if (honeypot.trim()) return

    // On mobile steps 1–2 the form's submit action is "Continue", so the
    // Enter key and the Continue button behave identically.
    if (isMobile && step < STEPS.length - 1) {
      goNext()
      return
    }

    const nextErrors = validateEnquiry(values, VALIDATION_OPTIONS)

    // Defensive: if earlier-step values somehow became invalid after being
    // completed, send the visitor back to the first failing step instead of
    // reporting errors for fields that are not on screen.
    if (isMobile && Object.keys(nextErrors).length > 0) {
      const failingStep = STEPS.findIndex((entry) =>
        entry.fields.some((field) => nextErrors[field]),
      )
      if (failingStep !== -1 && failingStep < step) {
        const stepErrors = {}
        for (const field of STEPS[failingStep].fields) {
          if (nextErrors[field]) stepErrors[field] = nextErrors[field]
        }
        showValidationErrors(stepErrors)
        setDirection('back')
        setStep(failingStep)
        return
      }
    }

    showValidationErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    if (contactEndpoint) {
      void submitToEndpoint()
      return
    }

    if (Date.now() < actionLockRef.current) return
    actionLockRef.current = Date.now() + 1200
    openMailtoDraft()
  }

  const handleWhatsApp = () => {
    if (busyRef.current || Date.now() < actionLockRef.current) return

    const nextErrors = validateEnquiry(values, VALIDATION_OPTIONS)
    showValidationErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    if (!whatsappNumber) {
      setWhatsappFallbackUrl('')
      setStatus('whatsapp-unavailable')
      return
    }

    const url = buildWhatsAppUrl(values, whatsappNumber)
    if (!url) {
      setWhatsappFallbackUrl('')
      setStatus('whatsapp-unavailable')
      return
    }

    actionLockRef.current = Date.now() + 1200
    setWhatsappFallbackUrl(url)
    setStatus('whatsapp')
    // Called synchronously from the click handler so popup blockers allow it.
    // A blocked window is handled by the visible fallback link in the status.
    window.open(url, '_blank', 'noopener,noreferrer')
  }

  const copyTextFallback = (text) => {
    const textarea = document.createElement('textarea')
    textarea.value = text
    textarea.setAttribute('readonly', '')
    textarea.style.position = 'fixed'
    textarea.style.top = '-9999px'
    document.body.appendChild(textarea)
    textarea.select()
    let copied = false
    try {
      copied = document.execCommand('copy')
    } catch {
      copied = false
    }
    document.body.removeChild(textarea)
    return copied
  }

  const handleCopy = async () => {
    const text = buildEnquiryText(values)
    let copied = false
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text)
        copied = true
      } else {
        copied = copyTextFallback(text)
      }
    } catch {
      copied = copyTextFallback(text)
    }
    setCopyState(copied ? 'copied' : 'failed')
  }

  const handleReset = () => {
    setValues(INITIAL_VALUES)
    setErrors({})
    setStatus('idle')
    setMailtoFallbackUrl('')
    setWhatsappFallbackUrl('')
    setCopyState('idle')
    setHoneypot('')
    setStep(0)
    setDirection('forward')
    window.requestAnimationFrame(() => document.getElementById('enquiry-name')?.focus())
  }

  const fieldError = (field) =>
    errors[field] ? (
      <p className="contact-error" id={`enquiry-${field}-error`}>
        {errors[field]}
      </p>
    ) : null

  const orderedErrors = FIELD_ORDER.filter((field) => errors[field])
  const messageCount = values.message.length

  // Shared field markup — rendered by both the desktop full form and the
  // mobile wizard so validation, ids and behaviour can never drift apart.
  const fields = {
    name: (
      <div className="contact-field contact-field--full">
        <label className="contact-label" htmlFor="enquiry-name">
          Full name
          <span className="contact-required" aria-hidden="true">
            *
          </span>
          <span className="sr-only"> (required)</span>
        </label>
        <input
          className="contact-input"
          id="enquiry-name"
          name="name"
          type="text"
          autoComplete="name"
          placeholder="Your full name"
          value={values.name}
          onChange={handleChange}
          onBlur={() => handleBlur('name')}
          required
          aria-invalid={errors.name ? 'true' : undefined}
          aria-describedby={describedBy('name')}
        />
        {fieldError('name')}
      </div>
    ),

    email: (
      <div className="contact-field">
        <label className="contact-label" htmlFor="enquiry-email">
          Email
          <span className="contact-required" aria-hidden="true">
            *
          </span>
          <span className="sr-only"> (required)</span>
        </label>
        <input
          className="contact-input"
          id="enquiry-email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={values.email}
          onChange={handleChange}
          onBlur={() => handleBlur('email')}
          required
          aria-invalid={errors.email ? 'true' : undefined}
          aria-describedby={describedBy('email')}
        />
        {fieldError('email')}
      </div>
    ),

    phone: (
      <div className="contact-field">
        <label className="contact-label" htmlFor="enquiry-phone">
          Phone
          <span className="contact-required" aria-hidden="true">
            *
          </span>
          <span className="sr-only"> (required)</span>
        </label>
        <input
          className="contact-input"
          id="enquiry-phone"
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="+254 7xx xxx xxx"
          value={values.phone}
          onChange={handleChange}
          onBlur={() => handleBlur('phone')}
          required
          aria-invalid={errors.phone ? 'true' : undefined}
          aria-describedby={describedBy('phone')}
        />
        {fieldError('phone')}
      </div>
    ),

    service: (
      <div className="contact-field">
        <label className="contact-label" htmlFor="enquiry-service">
          Service required
          <span className="contact-required" aria-hidden="true">
            *
          </span>
          <span className="sr-only"> (required)</span>
        </label>
        <select
          className={`contact-select${values.service ? '' : ' is-placeholder'}`}
          id="enquiry-service"
          name="service"
          value={values.service}
          onChange={handleChange}
          onBlur={() => handleBlur('service')}
          required
          aria-invalid={errors.service ? 'true' : undefined}
          aria-describedby={describedBy('service')}
        >
          <option value="" disabled>
            Select a service
          </option>
          {SERVICE_OPTIONS.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
        {fieldError('service')}
      </div>
    ),

    budget: (
      <div className="contact-field">
        <label className="contact-label" htmlFor="enquiry-budget">
          Estimated budget
          <span className="contact-optional">Optional</span>
        </label>
        <select
          className={`contact-select${values.budget ? '' : ' is-placeholder'}`}
          id="enquiry-budget"
          name="budget"
          value={values.budget}
          onChange={handleChange}
          onBlur={() => handleBlur('budget')}
          aria-invalid={errors.budget ? 'true' : undefined}
          aria-describedby={describedBy('budget')}
        >
          <option value="">Select a range (optional)</option>
          {BUDGET_OPTIONS.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
        {fieldError('budget')}
      </div>
    ),

    location: (
      <div className="contact-field contact-field--full">
        <label className="contact-label" htmlFor="enquiry-location">
          Project location
          <span className="contact-optional">Optional</span>
        </label>
        <input
          className="contact-input"
          id="enquiry-location"
          name="location"
          type="text"
          autoComplete="address-level2"
          placeholder="e.g. neighbourhood or town"
          value={values.location}
          onChange={handleChange}
          onBlur={() => handleBlur('location')}
          aria-invalid={errors.location ? 'true' : undefined}
          aria-describedby={describedBy('location')}
        />
        {fieldError('location')}
      </div>
    ),

    message: (
      <div className="contact-field contact-field--full">
        <label className="contact-label" htmlFor="enquiry-message">
          Project details
          <span className="contact-required" aria-hidden="true">
            *
          </span>
          <span className="sr-only"> (required)</span>
        </label>
        <textarea
          className="contact-textarea"
          id="enquiry-message"
          name="message"
          rows={5}
          placeholder="What would you like made or fitted?"
          value={values.message}
          onChange={handleChange}
          onBlur={() => handleBlur('message')}
          required
          aria-invalid={errors.message ? 'true' : undefined}
          aria-describedby={describedBy('message', 'enquiry-message-hint')}
        />
        <p className="contact-hint" id="enquiry-message-hint">
          Include room, size, timeline or references if you have them. At least 20
          characters.
        </p>
        {messageCount > 1000 ? (
          <p
            className={`contact-hint contact-message-count${
              messageCount > 1200 ? ' is-over' : ''
            }`}
            aria-hidden="true"
          >
            {messageCount.toLocaleString('en-GB')} / 1,200 characters
          </p>
        ) : null}
        {fieldError('message')}
      </div>
    ),
  }

  const submitActions = (
    <div className="contact-actions">
      <button
        type="submit"
        className="contact-submit"
        disabled={status === 'submitting'}
        aria-busy={status === 'submitting' ? 'true' : undefined}
      >
        <span>
          {status === 'submitting'
            ? 'Sending…'
            : contactEndpoint
              ? 'Send enquiry'
              : 'Open email draft'}
        </span>
        <span className="contact-submit__arrow" aria-hidden="true">
          {status === 'submitting' ? (
            <span className="contact-spinner" />
          ) : (
            <ArrowIcon />
          )}
        </span>
      </button>

      {whatsappNumber ? (
        <button
          type="button"
          className="contact-whatsapp"
          onClick={handleWhatsApp}
          disabled={status === 'submitting'}
        >
          <WhatsAppGlyph />
          <span>Continue in WhatsApp</span>
        </button>
      ) : null}

      <button type="button" className="contact-copy" onClick={handleCopy}>
        <span>{copyState === 'copied' ? 'Enquiry copied' : 'Copy enquiry'}</span>
      </button>
    </div>
  )

  const submissionStatus = (
    <>
      {copyState === 'copied' ? (
        <p className="contact-copy-status" role="status">
          Enquiry copied to your clipboard.
        </p>
      ) : null}

      {copyState === 'failed' ? (
        <div className="contact-copy-fallback">
          <label className="contact-label" htmlFor="enquiry-copy-text">
            Your enquiry text
          </label>
          <textarea
            className="contact-textarea"
            id="enquiry-copy-text"
            rows={6}
            readOnly
            value={buildEnquiryText(values)}
            onFocus={(event) => {
              event.currentTarget.select()
              event.currentTarget.setSelectionRange(
                0,
                event.currentTarget.value.length,
              )
            }}
          />
          <p className="contact-hint">Select and copy this text.</p>
        </div>
      ) : null}

      {status === 'email-draft' ? (
        <div className="contact-status" role="status">
          <p>
            Your email app should open with the enquiry filled in. Nothing is sent until
            you press send there. If it didn’t open,{' '}
            <a href={mailtoFallbackUrl}>open the email draft again</a> or email{' '}
            <a href={`mailto:${CONTACT_DETAILS.email}`}>{CONTACT_DETAILS.email}</a>.
          </p>
        </div>
      ) : null}

      {status === 'whatsapp' ? (
        <div className="contact-status" role="status">
          <p>
            WhatsApp should open in a new tab with your message ready to send. Nothing is
            sent until you press send in WhatsApp.{' '}
            <a
              href={whatsappFallbackUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              Open WhatsApp in a new tab
            </a>{' '}
            if it didn’t open automatically.
          </p>
        </div>
      ) : null}

      {status === 'whatsapp-unavailable' ? (
        <div className="contact-status" role="status">
          <p>
            WhatsApp isn’t available right now — please email{' '}
            <a href={`mailto:${CONTACT_DETAILS.email}`}>{CONTACT_DETAILS.email}</a> or
            call <a href={phoneOne.href}>{phoneOne.display}</a>.
          </p>
        </div>
      ) : null}
    </>
  )

  const helpAndPrivacy = (
    <>
      <div className="contact-form__help">
        <p>
          {contactEndpoint
            ? 'Your enquiry is sent directly to Renocon. You’ll see a confirmation here.'
            : 'This opens your email app with the enquiry filled in. Nothing is sent until you press send there.'}
        </p>
        {whatsappNumber ? (
          <p>
            WhatsApp opens in a new tab with your message ready to send. Nothing is sent
            until you press send in WhatsApp.
          </p>
        ) : (
          <p>
            WhatsApp isn’t available right now — please email{' '}
            <a href={`mailto:${CONTACT_DETAILS.email}`}>{CONTACT_DETAILS.email}</a> or
            call <a href={phoneOne.href}>{phoneOne.display}</a>.
          </p>
        )}
      </div>

      <p className="contact-form__privacy">
        {contactEndpoint
          ? 'Your details are used only to respond to this enquiry. They are sent through the configured enquiry endpoint and are not stored on this website.'
          : 'Your details are used only to respond to this enquiry. Nothing is stored on this website.'}
      </p>
    </>
  )

  const currentStep = STEPS[step]
  const isLastStep = step === STEPS.length - 1

  return (
    <section className="contact-form" id="enquiry-form" aria-labelledby="contact-form-title">
      <div className="wrap contact-form__grid">
        <div className="contact-form__rail" data-reveal>
          <p className="eyebrow eyebrow--light">
            <span className="eyebrow__mark" aria-hidden="true" />
            Project enquiry
          </p>

          <h2 className="contact-form__title" id="contact-form-title">
            A few details to <em>begin</em>
            <span className="contact-form__period">.</span>
          </h2>

          <p className="contact-form__copy">
            Share as much or as little as you like. The more we know about the space, the more
            useful our first conversation can be.
          </p>

          <div className="contact-form__talk">
            <p className="contact-form__talk-title">Prefer to talk?</p>
            <div className="contact-form__talk-list">
              <div className="contact-form__talk-item">
                <span className="contact-form__talk-label">Call</span>
                <a href={phoneOne.href}>{phoneOne.display}</a>
                <a href={phoneTwo.href}>{phoneTwo.display}</a>
              </div>

              {whatsappHref ? (
                <div className="contact-form__talk-item">
                  <span className="contact-form__talk-label">WhatsApp</span>
                  <a href={whatsappHref} target="_blank" rel="noopener noreferrer">
                    {whatsappDisplay}
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                </div>
              ) : null}

              <div className="contact-form__talk-item">
                <span className="contact-form__talk-label">Email</span>
                <a href={`mailto:${CONTACT_DETAILS.email}`}>{CONTACT_DETAILS.email}</a>
              </div>
            </div>
          </div>

          <p className="contact-form__rail-note">Nairobi, Kenya</p>
        </div>

        <div className="contact-form__sheet" data-reveal ref={sheetRef}>
          {status === 'success' ? (
            <div className="contact-success">
              <p className="contact-success__eyebrow">Enquiry form</p>
              <h3 className="contact-success__title" ref={successRef} tabIndex={-1}>
                Thank you — your enquiry has been <em>sent</em>
                <span className="contact-form__period">.</span>
              </h3>
              <p className="contact-success__copy">
                Your enquiry has been sent to Renocon. We’ll be in touch using the details you
                provided.
              </p>
              <button type="button" className="contact-submit" onClick={handleReset}>
                <span>Send another enquiry</span>
                <span className="contact-submit__arrow" aria-hidden="true">
                  <ArrowIcon />
                </span>
              </button>
            </div>
          ) : (
            <>
              <div className="contact-form__head">
                <p className="contact-form__eyebrow">Enquiry form</p>
                <p className="contact-form__note">Fields marked * are required.</p>
              </div>

              {orderedErrors.length > 0 ? (
                <div
                  className="contact-errors"
                  role="alert"
                  tabIndex={-1}
                  ref={errorSummaryRef}
                  aria-labelledby="contact-errors-title"
                >
                  <p className="contact-errors__title" id="contact-errors-title">
                    Please check the highlighted fields.
                  </p>
                  <ul className="contact-errors__list">
                    {orderedErrors.map((field) => (
                      <li key={field}>
                        <a
                          href={`#enquiry-${field}`}
                          onClick={(event) => handleSummaryLink(event, field)}
                        >
                          {FIELD_LABELS[field]}: {errors[field]}
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {status === 'error' ? (
                <div className="contact-status contact-status--error" role="alert">
                  <p>
                    We couldn’t send your enquiry. Your details are still here. Please try again,
                    or email{' '}
                    <a href={`mailto:${CONTACT_DETAILS.email}`}>{CONTACT_DETAILS.email}</a>.
                  </p>
                  <p className="contact-status__link">
                    <a href={mailtoFallbackUrl}>Open email draft instead</a>
                  </p>
                </div>
              ) : null}

              <form
                className="contact-form__form"
                noValidate
                onSubmit={handleSubmit}
                aria-labelledby="contact-form-title"
              >
                <input
                  className="contact-honeypot"
                  type="text"
                  name="companyWebsite"
                  value={honeypot}
                  onChange={(event) => setHoneypot(event.target.value)}
                  tabIndex={-1}
                  autoComplete="off"
                  aria-hidden="true"
                />

                {isMobile ? (
                  <div className="contact-wizard">
                    <ol className="contact-steps" aria-label="Enquiry steps">
                      {STEPS.map((entry, index) => (
                        <li
                          key={entry.id}
                          className={`contact-steps__item${
                            index === step ? ' is-active' : ''
                          }${index < step ? ' is-done' : ''}`}
                          aria-current={index === step ? 'step' : undefined}
                        >
                          <span className="contact-steps__num" aria-hidden="true">
                            {String(index + 1).padStart(2, '0')}
                          </span>
                          <span className="contact-steps__label" aria-hidden="true">
                            {entry.title}
                          </span>
                        </li>
                      ))}
                    </ol>

                    <div
                      className={`contact-step contact-step--${direction}`}
                      key={step}
                    >
                      <div className="contact-step__head">
                        <p className="contact-step__count">
                          Step {step + 1} of {STEPS.length}
                        </p>
                        <h3
                          className="contact-step__title"
                          ref={stepTitleRef}
                          tabIndex={-1}
                        >
                          {currentStep.title}
                          <span className="contact-form__period">.</span>
                        </h3>
                        <p className="contact-step__copy">{currentStep.copy}</p>
                      </div>

                      <fieldset className="contact-fieldset">
                        <legend className="sr-only">{currentStep.title}</legend>
                        <div className="contact-fields">
                          {currentStep.fields.map((field) => fields[field])}
                        </div>
                      </fieldset>

                      <div className="contact-step-nav">
                        {step > 0 ? (
                          <button
                            type="button"
                            className="contact-step-nav__back"
                            onClick={goBack}
                          >
                            Back
                          </button>
                        ) : null}

                        {!isLastStep ? (
                          <button
                            type="submit"
                            className="contact-submit contact-step-nav__next"
                          >
                            <span>Continue</span>
                            <span className="contact-submit__arrow" aria-hidden="true">
                              <ArrowIcon />
                            </span>
                          </button>
                        ) : null}
                      </div>

                      {isLastStep ? (
                        <>
                          {submitActions}
                          {submissionStatus}
                          {helpAndPrivacy}
                        </>
                      ) : null}
                    </div>
                  </div>
                ) : (
                  <>
                    <fieldset className="contact-fieldset">
                      <legend className="contact-fieldset__legend">01 — Your details</legend>
                      <div className="contact-fields">
                        {fields.name}
                        {fields.email}
                        {fields.phone}
                      </div>
                    </fieldset>

                    <fieldset className="contact-fieldset">
                      <legend className="contact-fieldset__legend">02 — Your project</legend>
                      <div className="contact-fields">
                        {fields.service}
                        {fields.budget}
                        {fields.location}
                        {fields.message}
                      </div>
                    </fieldset>

                    {submitActions}
                    {submissionStatus}
                    {helpAndPrivacy}
                  </>
                )}
              </form>
            </>
          )}
        </div>
      </div>
    </section>
  )
}
