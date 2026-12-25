import Icon from './icons.jsx'
import { initials, statusTone } from './format.js'

export function BrandMark({ compact = false }) {
  return (
    <span className={`adm-brand${compact ? ' adm-brand--compact' : ''}`} aria-hidden="true">
      <span className="adm-brand__symbol">
        <svg viewBox="0 0 28 28" width="28" height="28" fill="none" aria-hidden="true">
          <rect x="1.2" y="1.2" width="25.6" height="25.6" rx="8" fill="url(#admBrandGrad)" />
          <path d="M8 19.4V8.6h6.1c2.7 0 4.4 1.5 4.4 3.8 0 1.8-1 3-2.6 3.5l3.3 3.5h-3l-2.9-3.2h-2.6v3.2H8Zm2.7-5.4h3.1c1.3 0 2-.6 2-1.6s-.7-1.5-2-1.5h-3.1v3.1Z" fill="#fff7f5" />
          <defs>
            <linearGradient id="admBrandGrad" x1="4" y1="2" x2="24" y2="27" gradientUnits="userSpaceOnUse">
              <stop stopColor="var(--adm-accent-light)" />
              <stop offset="0.55" stopColor="var(--adm-accent)" />
              <stop offset="1" stopColor="var(--adm-accent-deep)" />
            </linearGradient>
          </defs>
        </svg>
      </span>
      <span className="adm-brand__text">
        <span className="adm-brand__name">Renocon</span>
        {compact ? null : <span className="adm-brand__sub">Interiors &amp; Joinery</span>}
      </span>
    </span>
  )
}

export function StatusPill({ status, className = '' }) {
  return (
    <span className={`adm-pill adm-pill--${statusTone(status)}${className ? ` ${className}` : ''}`}>
      <span className="adm-pill__dot" aria-hidden="true" />
      {status}
    </span>
  )
}

export function Avatar({ name, size = 'md' }) {
  return (
    <span className={`adm-avatar adm-avatar--${size}`} aria-hidden="true">
      {initials(name, 'A')}
    </span>
  )
}

const ALERT_ICONS = {
  error: 'alert',
  warning: 'alert',
  success: 'check',
  info: 'info',
}

export function Alert({ tone = 'info', children, className = '', showIcon = true }) {
  return (
    <div
      className={`adm-alert adm-alert--${tone}${className ? ` ${className}` : ''}`}
      role={tone === 'error' ? 'alert' : 'status'}
    >
      {showIcon ? (
        <span className="adm-alert__icon" aria-hidden="true">
          <Icon name={ALERT_ICONS[tone] || 'info'} size={16} />
        </span>
      ) : null}
      <div className="adm-alert__body">{children}</div>
    </div>
  )
}

export function Segmented({ options, value, onChange, ariaLabel, disabled = false }) {
  return (
    <div className="adm-seg" role="group" aria-label={ariaLabel}>
      {options.map((option) => {
        const active = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            className={`adm-seg__btn${active ? ' is-active' : ''}`}
            aria-pressed={active}
            aria-label={option.ariaLabel || option.label}
            disabled={disabled}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}

export function Skeleton({ className = '', style }) {
  return <span className={`adm-skeleton${className ? ` ${className}` : ''}`} style={style} aria-hidden="true" />
}

export function Spinner({ size = 16 }) {
  return (
    <span
      className="adm-spinner"
      style={{ width: size, height: size }}
      role="presentation"
      aria-hidden="true"
    />
  )
}

export function EmptyState({ icon = 'inbox', title, children, action }) {
  return (
    <div className="adm-empty">
      <span className="adm-empty__icon" aria-hidden="true">
        <Icon name={icon} size={22} />
      </span>
      <p className="adm-empty__title">{title}</p>
      {children ? <div className="adm-empty__body">{children}</div> : null}
      {action ? <div className="adm-empty__action">{action}</div> : null}
    </div>
  )
}
