import ArrowIcon from '../ArrowIcon'
import Picture from '../Picture'
import { CONTACT_PATH } from '../../data/content'
import { wardrobes } from '../../data/services'

// SECTION 04 — 02 Wardrobes. Dark, warm natural canvas with airy serif type,
// a large wardrobe photograph and a small intentional crop of its shelving
// and shoe-rack detail, staggered beside the copy.
export default function WardrobesSection() {
  const { n, name, meta, titleEm, copy, fittings, cta, main, detail } = wardrobes

  return (
    <section className="svc-wardrobes" id="wardrobes" aria-labelledby="svc-wardrobes-title">
      <div className="wrap">
        <div className="svc-wardrobes__top" data-reveal>
          <p className="svc-eyebrow svc-eyebrow--light">
            <span className="svc-eyebrow__num">{n}</span>
            <span className="svc-eyebrow__line" aria-hidden="true" />
            {name}
          </p>
          <p className="svc-meta svc-meta--light">{meta}</p>
        </div>

        <div className="svc-wardrobes__grid">
          <h2 className="svc-wardrobes__title" id="svc-wardrobes-title" data-reveal>
            <span className="svc-wardrobes__name">{name}</span>{' '}
            <em className="svc-wardrobes__em">
              {titleEm.replace(/\.$/, '')}
              <span className="svc-red svc-red--light">.</span>
            </em>
          </h2>

          <figure className="svc-wardrobes__main" data-reveal="image">
            <div className="svc-photo svc-wardrobes__main-photo">
              <Picture slug={main.slug} sizes={main.sizes} alt={main.alt} />
            </div>
            <figcaption className="svc-caption svc-caption--light">
              <span>{main.caption}</span>
            </figcaption>
          </figure>

          <div className="svc-wardrobes__copy" data-reveal style={{ '--reveal-delay': '90ms' }}>
            <p>{copy}</p>
            <ul className="svc-wardrobes__fittings" aria-label="Wardrobe fittings">
              {fittings.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <a className="cta-link cta-link--lg cta-link--light" href={CONTACT_PATH}>
              <span>{cta}</span>
              <span className="cta-link__arrow" aria-hidden="true">
                <ArrowIcon />
              </span>
            </a>
          </div>

          <figure
            className="svc-wardrobes__detail"
            data-reveal="image"
            style={{ '--reveal-delay': '140ms' }}
          >
            <div className="svc-photo svc-wardrobes__detail-photo">
              <Picture slug={detail.slug} sizes={detail.sizes} alt={detail.alt} />
            </div>
            <figcaption className="svc-caption svc-caption--light">
              <span>{detail.caption}</span>
            </figcaption>
          </figure>
        </div>
      </div>
    </section>
  )
}
