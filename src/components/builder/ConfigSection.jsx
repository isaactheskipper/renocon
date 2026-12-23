export default function ConfigSection({ title, hint, children, className = '' }) {
  return (
    <section className={`cfg-section ${className}`.trim()}>
      <h3 className="cfg-section__title">{title}</h3>
      {hint ? <p className="cfg-section__hint">{hint}</p> : null}
      <div className="cfg-section__body">{children}</div>
    </section>
  )
}
