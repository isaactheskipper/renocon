import ArrowIcon from '../ArrowIcon'
import { CONTACT_PATH } from '../../data/content'

// SECTION 08 — Closing statement: minimal, typography-led closing on the warm
// cream canvas with charcoal type, a red full stop and one prominent
// START A CONVERSATION ↗ CTA leading to the Contact page.
export default function ServicesClosing() {
  return (
    <section className="svc-closing" aria-labelledby="svc-closing-title">
      <div className="wrap">
        <div className="svc-closing__meta" data-reveal>
          <p>
            Interiors <span aria-hidden="true">·</span> Furniture <span aria-hidden="true">·</span>{' '}
            Fit-outs
          </p>
          <p>Renocon Ltd — Nairobi, Kenya</p>
        </div>

        <h2 className="svc-closing__title" id="svc-closing-title" data-reveal>
          <span className="svc-closing__line">Let’s create</span>{' '}
          <span className="svc-closing__line">
            something <em>remarkable</em>
            <span className="svc-closing__period">.</span>
          </span>
        </h2>

        <div className="svc-closing__foot">
          <p className="svc-closing__copy" data-reveal style={{ '--reveal-delay': '80ms' }}>
            Have a space in mind? From a single kitchen or wardrobe to a complete interior
            fit-out, we’d be glad to hear what you’re planning.
          </p>
          <a
            className="svc-closing__cta"
            href={CONTACT_PATH}
            data-reveal
            style={{ '--reveal-delay': '140ms' }}
          >
            <span>Start a conversation</span>
            <span className="svc-closing__cta-arrow" aria-hidden="true">
              <ArrowIcon />
            </span>
          </a>
        </div>
      </div>
    </section>
  )
}
