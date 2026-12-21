import ArrowIcon from '../ArrowIcon'
import Picture from '../Picture'
import { CONTACT_PATH } from '../../data/content'
import { fitOuts } from '../../data/services'

// SECTION 07 — 05 Interior Fit-outs. Architectural editorial presentation:
// strong uppercase display type on warm paper, two immersive project
// photographs staggered in the grid, and a three-column service story
// (joinery, finishes, furniture).
export default function FitOutsSection() {
  const { n, name, meta, kicker, copy, cta, main, secondary, steps } = fitOuts

  return (
    <section className="svc-fitouts" id="interior-fit-outs" aria-labelledby="svc-fitouts-title">
      <div className="wrap">
        <div className="svc-fitouts__top" data-reveal>
          <p className="svc-eyebrow">
            <span className="svc-eyebrow__num">{n}</span>
            <span className="svc-eyebrow__line" aria-hidden="true" />
            {name}
          </p>
          <p className="svc-meta">{meta}</p>
        </div>

        <div className="svc-fitouts__head">
          <h2 className="svc-fitouts__title" id="svc-fitouts-title" data-reveal>
            <span className="svc-fitouts__word">Interior</span>{' '}
            <span className="svc-fitouts__word">
              Fit-outs<span className="svc-fitouts__tick" aria-hidden="true" />
            </span>
          </h2>

          <div className="svc-fitouts__aside" data-reveal style={{ '--reveal-delay': '90ms' }}>
            <p className="svc-fitouts__kicker">{kicker}</p>
            <p className="svc-fitouts__copy">{copy}</p>
            <a className="cta-link cta-link--lg" href={CONTACT_PATH}>
              <span>{cta}</span>
              <span className="cta-link__arrow" aria-hidden="true">
                <ArrowIcon />
              </span>
            </a>
          </div>
        </div>

        <div className="svc-fitouts__collage">
          <figure className="svc-fitouts__main" data-reveal="image">
            <div className="svc-photo svc-fitouts__main-photo">
              <Picture slug={main.slug} sizes={main.sizes} alt={main.alt} />
            </div>
            <figcaption className="svc-caption">
              <span>{main.caption}</span>
            </figcaption>
          </figure>

          <figure
            className="svc-fitouts__secondary"
            data-reveal="image"
            style={{ '--reveal-delay': '130ms' }}
          >
            <div className="svc-photo svc-fitouts__secondary-photo">
              <Picture slug={secondary.slug} sizes={secondary.sizes} alt={secondary.alt} />
            </div>
            <figcaption className="svc-caption">
              <span>{secondary.caption}</span>
            </figcaption>
          </figure>
        </div>

        <ol className="svc-fitouts__steps">
          {steps.map((step, index) => (
            <li
              className="svc-fitouts__step"
              key={step.n}
              data-reveal
              style={{ '--reveal-delay': `${index * 70}ms` }}
            >
              <div className="svc-fitouts__step-head">
                <span className="svc-fitouts__step-num" aria-hidden="true">
                  {step.n}
                </span>
                <h3 className="svc-fitouts__step-title">{step.title}</h3>
              </div>
              <p className="svc-fitouts__step-copy">{step.copy}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
