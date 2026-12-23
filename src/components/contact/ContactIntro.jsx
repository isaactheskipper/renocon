import ArrowIcon from '../ArrowIcon'
import Picture from '../Picture'
import {
  CONTACT_DETAILS,
  whatsappDisplay,
  whatsappHref,
} from '../../data/contact'
import { BUILDER_PATH } from '../../data/content'

// Contact page — Section 01: introduction.
// Split editorial hero: warm-paper copy and verified direct contact links on
// the left, an authentic Renocon reception-desk photograph on the right.
export default function ContactIntro() {
  const [phoneOne, phoneTwo] = CONTACT_DETAILS.phones

  return (
    <section className="contact-intro" id="contact-page" aria-labelledby="contact-intro-title">
      <div className="wrap contact-intro__grid">
        <div className="contact-intro__copy" data-reveal>
          <p className="eyebrow">
            <span className="eyebrow__mark" aria-hidden="true" />
            Contact
          </p>

          <h1 className="contact-intro__title" id="contact-intro-title">
            <span className="contact-intro__line">Tell us what</span>{' '}
            <span className="contact-intro__line">
              you’re <em>planning</em>
              <span className="contact-intro__period">.</span>
            </span>
          </h1>

          <p className="contact-intro__lede">
            A kitchen, a wardrobe, a fit-out or a one-off piece — share a few details and we’ll
            take it from there.
          </p>

          <div className="contact-intro__actions">
            <a className="cta-link contact-intro__jump" href="#enquiry-form">
              Start an enquiry
              <span className="cta-link__arrow" aria-hidden="true">
                <ArrowIcon direction="down" />
              </span>
            </a>
            <a className="cta-link contact-intro__builder" href={BUILDER_PATH}>
              Build your project &amp; estimate
              <span className="cta-link__arrow" aria-hidden="true">
                <ArrowIcon />
              </span>
            </a>
          </div>

          <ul className="contact-intro__contacts" aria-label="Direct contact details">
            <li className="contact-intro__contact">
              <span className="contact-intro__contact-label">Email</span>
              <a
                className="contact-intro__contact-value"
                href={`mailto:${CONTACT_DETAILS.email}`}
              >
                {CONTACT_DETAILS.email}
              </a>
            </li>

            {whatsappHref ? (
              <li className="contact-intro__contact">
                <span className="contact-intro__contact-label">WhatsApp</span>
                <a
                  className="contact-intro__contact-value"
                  href={whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {whatsappDisplay}
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              </li>
            ) : null}

            <li className="contact-intro__contact">
              <span className="contact-intro__contact-label">Call</span>
              <span className="contact-intro__contact-lines">
                <a className="contact-intro__contact-value" href={phoneOne.href}>
                  {phoneOne.display}
                </a>
                <a className="contact-intro__contact-value" href={phoneTwo.href}>
                  {phoneTwo.display}
                </a>
              </span>
            </li>
          </ul>

          <p className="contact-intro__meta">Nairobi, Kenya</p>
        </div>

        <figure className="contact-intro__media" data-reveal="image">
          <div className="contact-intro__photo">
            <Picture
              slug="reception-desk"
              eager
              sizes="(max-width: 1040px) 92vw, (max-width: 1480px) 46vw, 700px"
              alt="Reception desk with dark timber wall panelling, framed artwork and pendant lighting"
            />
          </div>
          <figcaption className="contact-caption">Reception desk &amp; joinery</figcaption>
        </figure>
      </div>
    </section>
  )
}
