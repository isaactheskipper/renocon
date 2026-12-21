import ArrowIcon from '../ArrowIcon'
import Picture from '../Picture'
import { HOME_PATH } from '../../data/content'

// SECTION 01 — About hero (reference 01): split editorial panel,
// warm paper copy column left, tall authentic interior photograph right.
export default function AboutIntro() {
  return (
    <section className="about-intro" id="top" aria-labelledby="about-intro-title">
      <div className="about-intro__stage">
        <div className="about-intro__panel">
          <div className="about-intro__copy" data-reveal>
            <p className="eyebrow">
              <span className="eyebrow__mark" aria-hidden="true" />
              About Renocon
            </p>

            <h1 className="about-intro__title" id="about-intro-title">
              <span className="about-intro__line">Spaces shaped</span>{' '}
              <span className="about-intro__line">
                by <em>experience.</em>
              </span>{' '}
              <span className="about-intro__line">Crafted with</span>{' '}
              <span className="about-intro__line">
                purpose<span className="about-intro__period">.</span>
              </span>
            </h1>

            <div className="about-intro__lede">
              <p>
                At Renocon, we bring together bespoke furniture, specialist joinery and interior
                fit-outs to create spaces that balance thoughtful design with practical
                functionality.
              </p>
              <p>
                From carefully considered details to complete interior environments, our work
                reflects a commitment to craftsmanship, precision and quality in every stage of
                execution.
              </p>
            </div>

            <a className="cta-link cta-link--lg" href={`${HOME_PATH}#projects`}>
              <span>Explore our work</span>
              <span className="cta-link__arrow" aria-hidden="true">
                <ArrowIcon />
              </span>
            </a>
          </div>

          <figure className="about-intro__media" data-reveal="image">
            <Picture
              slug="white-kitchen-island"
              sizes="(max-width: 940px) 100vw, (max-width: 1640px) 48vw, 760px"
              eager
              alt="White handleless kitchen with a large island, black pendant lamps and stainless steel appliances"
            />
          </figure>
        </div>
      </div>
    </section>
  )
}
