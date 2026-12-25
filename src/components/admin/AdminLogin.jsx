import { useEffect, useState } from 'react'
import { HOME_PATH } from '../../data/content'
import { adminRequest } from '../../lib/adminApi'
import { supabase } from '../../lib/supabaseClient'
import Icon from './icons.jsx'
import { Alert, BrandMark } from './ui.jsx'

export default function AdminLogin({ onSuccess, initialMode = 'login' }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [mode, setMode] = useState(initialMode)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        setMode('reset')
        setError('')
        setMessage('')
      }
    })

    return () => subscription.unsubscribe()
  }, [])

  const submit = async (event) => {
    event.preventDefault()
    if (busy) return

    setError('')
    setMessage('')
    setBusy(true)

    try {
      if (mode === 'forgot') {
        const { error: resetError } = await supabase.auth.resetPasswordForEmail(
          email.trim(),
          { redirectTo: new URL(`${import.meta.env.BASE_URL}admin`, window.location.origin).toString() },
        )
        if (resetError) throw resetError

        setMessage('If an account exists for this email, a password recovery link has been sent.')
      } else if (mode === 'reset') {
        if (password.length < 8) {
          throw new Error('Your new password must be at least 8 characters.')
        }
        if (password !== confirmPassword) {
          throw new Error('The passwords do not match.')
        }

        const { error: updateError } = await supabase.auth.updateUser({
          password,
        })
        if (updateError) throw updateError

        const data = await adminRequest('/me')
        setMessage('Password updated successfully.')
        onSuccess(data.admin)
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        })
        if (signInError) throw signInError

        try {
          const data = await adminRequest('/me')
          onSuccess(data.admin)
        } catch (profileError) {
          await supabase.auth.signOut()
          throw profileError
        }
      }
    } catch (err) {
      setError(err?.message || 'The request could not be completed. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  const title = mode === 'forgot'
    ? 'Reset your password'
    : mode === 'reset'
      ? 'Choose a new password'
      : 'Welcome back'

  const description = mode === 'forgot'
    ? 'Enter your administrator email address and we will send you a password recovery link.'
    : mode === 'reset'
      ? 'Choose a new password for your Renocon administrator account.'
      : 'Sign in to review enquiries, manage quotations and maintain the provisional pricing configuration.'

  const submitLabel = busy
    ? 'Please wait…'
    : mode === 'forgot'
      ? 'Send recovery link'
      : mode === 'reset'
        ? 'Update password'
        : 'Sign in'

  return (
    <main className="adm-login">
      <div className="adm-login__shell">
        <section className="adm-login__aside" aria-hidden="true">
          <div className="adm-login__aside-top">
            <BrandMark />
            <span className="adm-login__badge">Staff area</span>
          </div>
          <div className="adm-login__pitch">
            <p className="adm-eyebrow">Renocon Project Builder</p>
            <h2>Every enquiry, quotation and rate in one clear view.</h2>
            <p>
              Track incoming requests from first submission through to a decision, and keep the
              indicative pricing behind the Project Builder under careful review.
            </p>
          </div>
          <div className="adm-login__decor" aria-hidden="true">
            <span style={{ '--h': '34%' }} />
            <span style={{ '--h': '58%' }} />
            <span style={{ '--h': '44%' }} />
            <span style={{ '--h': '78%' }} />
            <span style={{ '--h': '62%' }} />
            <span style={{ '--h': '92%' }} />
            <span style={{ '--h': '70%' }} />
            <span style={{ '--h': '84%' }} />
            <span style={{ '--h': '52%' }} />
            <span style={{ '--h': '68%' }} />
          </div>
          <ul className="adm-login__points">
            <li>
              <span><Icon name="chart" size={15} /></span>
              Live overview of enquiry volume, status and pipeline
            </li>
            <li>
              <span><Icon name="inbox" size={15} /></span>
              Full quotation detail, secure attachments and status history
            </li>
            <li>
              <span><Icon name="sliders" size={15} /></span>
              Versioned pricing configuration with an audit trail
            </li>
          </ul>
        </section>

        <section className="adm-login__panel">
          <form className="adm-login__form" onSubmit={submit} noValidate>
            <div className="adm-login__mobilebrand">
              <BrandMark />
            </div>

            <p className="adm-eyebrow">Protected access</p>
            <h1 className="adm-login__title">{title}</h1>
            <p className="adm-login__lede">{description}</p>

            {error ? <Alert tone="error">{error}</Alert> : null}
            {message ? <Alert tone="success">{message}</Alert> : null}

            {mode !== 'reset' ? (
              <div className="adm-field">
                <label className="adm-label" htmlFor="admin-email">
                  Email address
                </label>
                <input
                  id="admin-email"
                  className="adm-input adm-input--lg"
                  type="email"
                  autoComplete="username"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@renocon.biz"
                  required
                />
              </div>
            ) : (
              <>
                <div className="adm-field">
                  <label className="adm-label" htmlFor="admin-password">
                    New password
                  </label>
                  <input
                    id="admin-password"
                    className="adm-input adm-input--lg"
                    type="password"
                    autoComplete="new-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    minLength={8}
                    required
                  />
                </div>
                <div className="adm-field">
                  <label className="adm-label" htmlFor="admin-confirm-password">
                    Confirm new password
                  </label>
                  <input
                    id="admin-confirm-password"
                    className="adm-input adm-input--lg"
                    type="password"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    minLength={8}
                    required
                  />
                </div>
              </>
            )}

            {mode === 'login' ? (
              <>
                <div className="adm-field">
                  <label className="adm-label" htmlFor="admin-password">
                    Password
                  </label>
                  <input
                    id="admin-password"
                    className="adm-input adm-input--lg"
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                  />
                </div>
                <button
                  type="button"
                  className="adm-linkbtn adm-login__forgot"
                  onClick={() => {
                    setMode('forgot')
                    setPassword('')
                    setError('')
                    setMessage('')
                  }}
                >
                  Forgot password?
                </button>
              </>
            ) : null}

            <button
              type="submit"
              className="adm-btn adm-btn--primary adm-btn--lg adm-login__submit"
              disabled={busy}
            >
              {busy ? <span className="adm-spinner adm-spinner--dark" aria-hidden="true" /> : null}
              {submitLabel}
            </button>

            {mode !== 'login' ? (
              <button
                type="button"
                className="adm-linkbtn adm-login__back"
                onClick={() => {
                  setMode('login')
                  setPassword('')
                  setConfirmPassword('')
                  setError('')
                  setMessage('')
                }}
              >
                <Icon name="arrowLeft" size={14} />
                Back to sign in
              </button>
            ) : null}

            {mode === 'login' ? (
              <>
                <p className="adm-login__note">
                  Accounts are managed through Supabase Auth. Access is granted only to active staff
                  accounts authorised in the admin_users table.
                </p>
                <a className="adm-linkbtn adm-login__back" href={HOME_PATH}>
                  <Icon name="arrowLeft" size={14} />
                  Back to the website
                </a>
              </>
            ) : null}
          </form>
        </section>
      </div>
    </main>
  )
}
