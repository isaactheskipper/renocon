import ArrowIcon from '../ArrowIcon'
import Picture from '../Picture'
import { CONTACT_PATH } from '../../data/content'
import { cnc } from '../../data/services'

// SECTION 05 — 03 CNC Services. Architectural, technical presentation on
// Renocon's cream canvas: a subtle drafting grid, oversized uppercase sans
// title, one wide sculpted-panel photograph with a relief-detail inset, and
// three aligned process columns.
export default function CncSection() {
  const { n, name, meta, titleEm, copy, cta, figureLabel, main, detail, steps } = cnc

  return (
    <section className="svc-cnc" id="cnc-services" aria-labelledby="svc-cnc-title">
      <div className="wrap">
        <div className="svc-cnc__top" data-reveal>
          <p className="svc-eyebrow">
            <span className="svc-eyebrow__num">{n}</span>
            <span className="svc-eyebrow__line" aria-hidden="true" />
            {name}
          </p>
          <p className="svc-meta">{meta}</p>
        </div>

        <div className="svc-cnc__head">
          <h2 className="svc-cnc__title" id="svc-cnc-title" data-reveal>
            <span className="svc-cnc__word">CNC</span>{' '}
            <span className="svc-cnc__word">
              Services<span className="svc-cnc__tick" aria-hidden="true" />
            </span>
          </h2>

          <div className="svc-cnc__aside" data-reveal style={{ '--reveal-delay': '90ms' }}>
            <p className="svc-cnc__em">
              {titleEm.replace(/\.$/, '')}
              <span className="svc-red">.</span>
            </p>
            <p className="svc-cnc__copy">{copy}</p>
          </div>
        </div>

        <div className="svc-cnc__stage">
          <figure className="svc-cnc__main" data-reveal="image">
            <div className="svc-photo svc-cnc__main-photo">
              <Picture slug={main.slug} sizes={main.sizes} alt={main.alt} />
            </div>
            <figcaption className="svc-cnc__figcap">
              <span className="svc-cnc__fignum">{figureLabel}</span>
              <span className="svc-caption">
                <span>{main.caption}</span>
              </span>
            </figcaption>
          </figure>

          <figure
            className="svc-cnc__detail"
            data-reveal="image"
            style={{ '--reveal-delay': '150ms' }}
          >
            <div className="svc-photo svc-cnc__detail-photo">
              <Picture slug={detail.slug} sizes={detail.sizes} alt={detail.alt} />
            </div>
            <figcaption className="svc-caption">
              <span>{detail.caption}</span>
            </figcaption>
          </figure>
        </div>

        <ol className="svc-cnc__steps">
          {steps.map((step, index) => (
            <li
              className="svc-cnc__step"
              key={step.n}
              data-reveal
              style={{ '--reveal-delay': `${index * 70}ms` }}
            >
              <span className="svc-cnc__step-num" aria-hidden="true">
                {step.n}
              </span>
              <h3 className="svc-cnc__step-title">{step.title}</h3>
              <p className="svc-cnc__step-copy">{step.copy}</p>
            </li>
          ))}
        </ol>

        <div className="svc-cnc__foot" data-reveal>
          <a className="cta-link cta-link--lg" href={CONTACT_PATH}>
            <span>{cta}</span>
            <span className="cta-link__arrow" aria-hidden="true">
              <ArrowIcon />
            </span>
          </a>
        </div>
      </div>
    </section>
  )
}
