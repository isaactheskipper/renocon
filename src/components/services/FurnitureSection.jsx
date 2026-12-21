import ArrowIcon from '../ArrowIcon'
import Picture from '../Picture'
import { CONTACT_PATH } from '../../data/content'
import { furniture } from '../../data/services'

// SECTION 06 — 04 Furniture. Magazine-inspired catalogue presentation on a
// rich espresso canvas: elegant serif type, large warm-timber photography
// staggered across the grid and numbered captions. Presentation only — no
// cart, prices or shopping functionality.
export default function FurnitureSection() {
  const { n, name, meta, titleEm, copy, cta, pieces } = furniture

  return (
    <section className="svc-furniture" id="furniture" aria-labelledby="svc-furniture-title">
      <div className="wrap">
        <div className="svc-furniture__top" data-reveal>
          <p className="svc-eyebrow svc-eyebrow--light">
            <span className="svc-eyebrow__num">{n}</span>
            <span className="svc-eyebrow__line" aria-hidden="true" />
            {name}
          </p>
          <p className="svc-meta svc-meta--light">{meta}</p>
        </div>

        <div className="svc-furniture__head">
          <h2 className="svc-furniture__title" id="svc-furniture-title" data-reveal>
            <span className="svc-furniture__name">{name}</span>{' '}
            <em className="svc-furniture__em">
              {titleEm.replace(/\.$/, '')}
              <span className="svc-red svc-red--light">.</span>
            </em>
          </h2>

          <div className="svc-furniture__aside" data-reveal style={{ '--reveal-delay': '90ms' }}>
            <p className="svc-furniture__copy">{copy}</p>
            <a className="cta-link cta-link--lg cta-link--light" href={CONTACT_PATH}>
              <span>{cta}</span>
              <span className="cta-link__arrow" aria-hidden="true">
                <ArrowIcon />
              </span>
            </a>
          </div>
        </div>

        <div className="svc-furniture__gallery">
          {pieces.map((piece, index) => (
            <figure
              className={`svc-furniture__piece svc-furniture__piece--${index + 1}`}
              key={piece.n}
              data-reveal="image"
              style={{ '--reveal-delay': `${index * 80}ms` }}
            >
              <div className="svc-photo svc-furniture__photo">
                <Picture slug={piece.slug} sizes={piece.sizes} alt={piece.alt} />
              </div>
              <figcaption className="svc-furniture__cap">
                <span className="svc-furniture__cap-num" aria-hidden="true">
                  {piece.n}
                </span>
                <span className="svc-furniture__cap-text">
                  <span className="svc-furniture__cap-title">{piece.title}</span>
                  <span className="svc-furniture__cap-sub">{piece.caption}</span>
                </span>
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  )
}
