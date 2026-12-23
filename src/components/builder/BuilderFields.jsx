// Small accessible form primitives shared by the Project Builder steps.

export function FieldError({ id, children }) {
  if (!children) return null
  return (
    <p className="bf-error" id={id} role="alert">
      {children}
    </p>
  )
}

function describedBy(...ids) {
  const value = ids.filter(Boolean).join(' ')
  return value || undefined
}

export function TextField({
  id,
  label,
  value,
  onChange,
  error,
  hint,
  unit,
  placeholder,
  required = false,
  autoComplete,
  type = 'text',
  inputMode,
  maxLength,
  disabled = false,
}) {
  const errorId = error ? `${id}-error` : undefined
  const hintId = hint ? `${id}-hint` : undefined
  return (
    <div className={`bf-field${error ? ' has-error' : ''}`}>
      <label className="bf-label" htmlFor={id}>
        {label}
        {required ? (
          <span className="bf-req" aria-hidden="true">
            {' '}
            *
          </span>
        ) : null}
      </label>
      <div className={`bf-inputwrap${unit ? ' has-unit' : ''}`}>
        <input
          id={id}
          className="bf-input"
          type={type}
          inputMode={inputMode}
          value={value ?? ''}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          autoComplete={autoComplete}
          maxLength={maxLength}
          disabled={disabled}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={describedBy(hintId, errorId)}
        />
        {unit ? (
          <span className="bf-unit" aria-hidden="true">
            {unit}
          </span>
        ) : null}
      </div>
      {hint && !error ? (
        <p className="bf-hint" id={hintId}>
          {hint}
        </p>
      ) : null}
      <FieldError id={errorId}>{error}</FieldError>
    </div>
  )
}

export function TextArea({
  id,
  label,
  value,
  onChange,
  error,
  hint,
  placeholder,
  rows = 3,
  maxLength,
  required = false,
}) {
  const errorId = error ? `${id}-error` : undefined
  const hintId = hint ? `${id}-hint` : undefined
  return (
    <div className={`bf-field bf-field--wide${error ? ' has-error' : ''}`}>
      <label className="bf-label" htmlFor={id}>
        {label}
        {required ? (
          <span className="bf-req" aria-hidden="true">
            {' '}
            *
          </span>
        ) : null}
      </label>
      <textarea
        id={id}
        className="bf-input bf-textarea"
        value={value ?? ''}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        rows={rows}
        maxLength={maxLength}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={describedBy(hintId, errorId)}
      />
      {hint && !error ? (
        <p className="bf-hint" id={hintId}>
          {hint}
        </p>
      ) : null}
      <FieldError id={errorId}>{error}</FieldError>
    </div>
  )
}

export function SelectField({ id, label, value, onChange, error, hint, options, required = false }) {
  const errorId = error ? `${id}-error` : undefined
  const hintId = hint ? `${id}-hint` : undefined
  return (
    <div className={`bf-field${error ? ' has-error' : ''}`}>
      <label className="bf-label" htmlFor={id}>
        {label}
        {required ? (
          <span className="bf-req" aria-hidden="true">
            {' '}
            *
          </span>
        ) : null}
      </label>
      <div className="bf-selectwrap">
        <select
          id={id}
          className="bf-input bf-select"
          value={value ?? ''}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={describedBy(hintId, errorId)}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>
      {hint && !error ? (
        <p className="bf-hint" id={hintId}>
          {hint}
        </p>
      ) : null}
      <FieldError id={errorId}>{error}</FieldError>
    </div>
  )
}

export function CheckMark() {
  return (
    <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" focusable="false">
      <path d="M2.5 8.5l3.4 3.4 7.6-7.8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

// Selectable card backed by a real radio or checkbox input. Keeps native
// keyboard semantics (arrow keys for radios, space for checkboxes) while
// rendering a premium editorial tile.
export function ChoiceCard({
  type = 'radio',
  name,
  value,
  checked,
  onChange,
  title,
  description,
  media = null,
  className = '',
  disabled = false,
}) {
  return (
    <label
      className={`choice-card${checked ? ' is-selected' : ''}${media ? ' choice-card--media' : ''} ${className}`.trim()}
    >
      <input
        className="choice-card__input sr-only"
        type={type}
        name={name}
        value={value}
        checked={checked}
        onChange={(event) => onChange(event.target.checked, value)}
        disabled={disabled}
      />
      {media}
      <span className="choice-card__body">
        <span className="choice-card__title">{title}</span>
        {description ? <span className="choice-card__desc">{description}</span> : null}
      </span>
      <span className="choice-card__check" aria-hidden="true">
        <CheckMark />
      </span>
    </label>
  )
}

export function CheckboxRow({ id, checked, onChange, label, description }) {
  return (
    <label className="check-row" htmlFor={id}>
      <input
        id={id}
        className="check-row__input"
        type="checkbox"
        checked={Boolean(checked)}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="check-row__box" aria-hidden="true">
        <CheckMark />
      </span>
      <span className="check-row__body">
        <span className="check-row__label">{label}</span>
        {description ? <span className="check-row__desc">{description}</span> : null}
      </span>
    </label>
  )
}

export function ErrorSummary({ title = 'Please review the following', items, summaryRef }) {
  if (!items || items.length === 0) return null
  return (
    <div className="bf-errorsummary" role="alert" ref={summaryRef} tabIndex={-1}>
      <p className="bf-errorsummary__title">{title}</p>
      <ul>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  )
}
