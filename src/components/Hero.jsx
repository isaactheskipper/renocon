import Picture from './Picture'

export default function Hero() {
  return (
    <section className="hero" id="top" aria-labelledby="hero-title">
      <div className="wrap">
        <div className="hero__eyebrow">
          <p>
            <span className="hero__dot" aria-hidden="true" />
            Renocon Ltd <span className="hero__slash">/</span> Interiors, joinery &amp; fit-outs
          </p>
          <p className="hero__place">Nairobi, Kenya</p>
        </div>

        <h1 className="hero__title" id="hero-title">
          <span className="hero__line">
            <span className="hero__line-inner">spaces crafted</span>
          </span>
          <span className="hero__line hero__line--indent">
            <span className="hero__line-inner hero__line-inner--delay">
              with <em>purpose</em>
              <span className="hero__period">.</span>
            </span>
          </span>
        </h1>

        <div className="hero__grid">
          <div className="hero__aside">
            <p className="hero__lede">
              Bespoke interiors, furniture and architectural fit-outs, thoughtfully made.
            </p>
            <a className="cta-link" href="#projects">
              <span>Explore our projects</span>
              <span className="cta-link__arrow" aria-hidden="true">
                ↗
              </span>
            </a>
          </div>

          <figure className="hero__figure">
            <div className="hero__media">
              <Picture
                slug="lounge-timber-panelling"
                sizes="(max-width: 860px) 94vw, (max-width: 1400px) 60vw, 860px"
                alt="Lounge with floor-to-ceiling windows, warm timber wall panelling and grey armchairs arranged around low tables"
                eager
              />
            </div>
            <figcaption className="hero__caption">
              <span className="hero__caption-mark" aria-hidden="true" />
              Timber-panelled lounge with fitted seating
            </figcaption>
          </figure>
        </div>
      </div>
    </section>
  )
}
