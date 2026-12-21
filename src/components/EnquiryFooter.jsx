import ArrowIcon from './ArrowIcon'
import {
  contact,
  CONTACT_PATH,
  footerServiceLinks,
  navigationFor,
  serviceHref,
} from '../data/content'

export default function EnquiryFooter({ page = 'home', compact = false }) {
  const links = navigationFor(page)
  const ctaHref = page === 'contact' ? '#enquiry-form' : CONTACT_PATH

  return (
    <footer className="enquiry" id="contact" aria-labelledby="enquiry-title">
      <div className="enquiry__band">
        <div className={`enquiry__panel${compact ? ' enquiry__panel--compact' : ''}`}>
          {compact ? (
            <div className="enquiry__compact-head">
              <h2 className="sr-only" id="enquiry-title">
                Renocon enquiries
              </h2>
              <p className="enquiry__lead">Renocon Ltd — Nairobi, Kenya</p>
              <p className="enquiry__compact-note">
                Interiors <span aria-hidden="true">·</span> Furniture{' '}
                <span aria-hidden="true">·</span> Fit-outs
              </p>
            </div>
          ) : (
            <div className="enquiry__top">
              <div className="enquiry__pitch">
                <p className="enquiry__lead">Planning a kitchen, a fit-out or something bespoke?</p>
                <h2 className="enquiry__title" id="enquiry-title">
                  Let’s talk it <em>through</em>
                  <span className="enquiry__period">.</span>
                </h2>
              </div>
              <a className="enquiry__cta" href={ctaHref}>
                <span>Start a conversation</span>
                <span className="enquiry__cta-arrow" aria-hidden="true">
                  <ArrowIcon />
                </span>
              </a>
            </div>
          )}

          <div className="enquiry__cols">
            <div className="enquiry__col">
              <p className="enquiry__label">New enquiries</p>
              <ul className="enquiry__list">
                <li>
                  <a href={`mailto:${contact.email}`}>{contact.email}</a>
                </li>
                {contact.phones.map((phone) => (
                  <li key={phone.href}>
                    <a href={phone.href}>{phone.display}</a>
                  </li>
                ))}
              </ul>
            </div>

            <div className="enquiry__col">
              <p className="enquiry__label">Visit / Post</p>
              <address className="enquiry__address">
                {contact.addressLines[0]}
                <br />
                {contact.addressLines[1]}
                <br />
                {contact.postal}
              </address>
            </div>

            <div className="enquiry__col">
              <p className="enquiry__label">Explore</p>
              <ul className="enquiry__list">
                {links.map((item) => (
                  <li key={item.id}>
                    <a href={item.href}>{item.label}</a>
                  </li>
                ))}
              </ul>
            </div>

            <div className="enquiry__col">
              <p className="enquiry__label">Services</p>
              <ul className="enquiry__list">
                {footerServiceLinks.map((item) => (
                  <li key={item.label}>
                    <a href={serviceHref(page, item.section)}>{item.label}</a>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="enquiry__wordmark" data-reveal aria-hidden="true">
            <svg viewBox="0 0 1000 150" preserveAspectRatio="xMidYMax meet" focusable="false">
              <text x="0" y="141" textLength="1000" lengthAdjust="spacingAndGlyphs">
                RENOCON
              </text>
            </svg>
          </div>
        </div>

        <div className="enquiry__meta">
          <p>Private redesign concept for Renocon Ltd — not an official website.</p>
          <p>Nairobi, Kenya</p>
        </div>
      </div>
    </footer>
  )
}
