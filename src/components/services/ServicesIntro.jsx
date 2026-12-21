import ArrowIcon from '../ArrowIcon'
import Picture from '../Picture'
import { servicesIntro } from '../../data/services'

// SECTION 01 — Services introduction: split editorial. Headline, short
// introduction and one restrained in-page link on the left; a prominent
// authentic interior photograph with a literal caption on the right.
export default function ServicesIntro() {
  const { eyebrow, lede, areas, jump, hero } = servicesIntro

  return (
    <section className="svc-intro" id="top" aria-labelledby="svc-intro-title">
      <div className="wrap">
        <div className="svc-intro__grid">
          <div className="svc-intro__copy" data-reveal>
            <p className="eyebrow">
              <span className="eyebrow__mark" aria-hidden="true" />
              {eyebrow}
            </p>

            <h1 className="svc-intro__title" id="svc-intro-title">
              <span className="svc-intro__line">Crafted interiors.</span>{' '}
              <span className="svc-intro__line">
                <em>Considered</em> solutions<span className="svc-intro__period">.</span>
              </span>
            </h1>

            <p className="svc-intro__lede">{lede}</p>

            <ul className="svc-intro__areas" aria-label="What we do">
              {areas.map((area) => (
                <li key={area}>{area}</li>
              ))}
            </ul>

            <a className="cta-link cta-link--lg svc-intro__jump" href="#directory">
              <span>{jump}</span>
              <span className="cta-link__arrow" aria-hidden="true">
                <ArrowIcon direction="down" />
              </span>
            </a>
          </div>

          <figure
            className="svc-intro__media"
            data-reveal="image"
            style={{ '--reveal-delay': '110ms' }}
          >
            <div className="svc-intro__photo svc-photo">
              <Picture slug={hero.slug} sizes={hero.sizes} alt={hero.alt} eager />
            </div>
            <figcaption className="svc-caption svc-intro__caption">
              <span>{hero.caption}</span>
            </figcaption>
          </figure>
        </div>
      </div>
    </section>
  )
}
