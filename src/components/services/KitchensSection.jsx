import ArrowIcon from '../ArrowIcon'
import Picture from '../Picture'
import { CONTACT_PATH } from '../../data/content'
import { kitchens } from '../../data/services'

// SECTION 03 — 01 Kitchens. Warm, earthy editorial treatment: oversized
// expressive serif with an italic second line, a staggered main and secondary
// photograph, restrained tags and a small detail-photo strip.
export default function KitchensSection() {
  const { n, name, meta, titleEm, copy, tags, cta, main, secondary, details } = kitchens

  return (
    <section className="svc-kitchens" id="kitchens" aria-labelledby="svc-kitchens-title">
      <div className="wrap">
        <div className="svc-kitchens__top" data-reveal>
          <p className="svc-eyebrow">
            <span className="svc-eyebrow__num">{n}</span>
            <span className="svc-eyebrow__line" aria-hidden="true" />
            {name}
          </p>
          <p className="svc-meta">{meta}</p>
        </div>

        <div className="svc-kitchens__grid">
          <h2 className="svc-kitchens__title" id="svc-kitchens-title" data-reveal>
            <span className="svc-kitchens__name">{name}</span>{' '}
            <em className="svc-kitchens__em">
              {titleEm.replace(/\.$/, '')}
              <span className="svc-red">.</span>
            </em>
          </h2>

          <div className="svc-kitchens__aside" data-reveal style={{ '--reveal-delay': '90ms' }}>
            <p className="svc-kitchens__copy">{copy}</p>
            <ul className="svc-tags" aria-label="Kitchen services">
              {tags.map((tag) => (
                <li key={tag}>{tag}</li>
              ))}
            </ul>
            <a className="cta-link cta-link--lg" href={CONTACT_PATH}>
              <span>{cta}</span>
              <span className="cta-link__arrow" aria-hidden="true">
                <ArrowIcon />
              </span>
            </a>
          </div>

          <figure className="svc-kitchens__main" data-reveal="image">
            <div className="svc-photo svc-kitchens__main-photo">
              <Picture slug={main.slug} sizes={main.sizes} alt={main.alt} />
            </div>
            <figcaption className="svc-caption">
              <span>{main.caption}</span>
            </figcaption>
          </figure>

          <figure
            className="svc-kitchens__secondary"
            data-reveal="image"
            style={{ '--reveal-delay': '130ms' }}
          >
            <div className="svc-photo svc-kitchens__secondary-photo">
              <Picture slug={secondary.slug} sizes={secondary.sizes} alt={secondary.alt} />
            </div>
            <figcaption className="svc-caption">
              <span>{secondary.caption}</span>
            </figcaption>
          </figure>

          <div className="svc-kitchens__details">
            {details.map((item, index) => (
              <figure
                className="svc-kitchens__detail"
                key={item.slug}
                data-reveal="image"
                style={{ '--reveal-delay': `${index * 80}ms` }}
              >
                <div className="svc-photo svc-kitchens__detail-photo">
                  <Picture slug={item.slug} sizes={item.sizes} alt={item.alt} />
                </div>
                <figcaption className="svc-caption">
                  <span>{item.caption}</span>
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
