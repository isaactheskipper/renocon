import ArrowIcon from '../ArrowIcon'
import { CONTACT_PATH } from '../../data/content'

// SECTION 05 — Closing statement (reference 05): spacious warm-cream canvas,
// rule + micro labels, oversized editorial heading with a red full stop,
// supporting copy and a single restrained Renocon-red CTA leading to the
// Contact page.
export default function ClosingStatement() {
  return (
    <section className="closing" aria-labelledby="closing-title">
      <div className="wrap">
        <div className="closing__meta" data-reveal>
          <p>
            Interiors <span aria-hidden="true">·</span> Furniture <span aria-hidden="true">·</span>{' '}
            Fit-outs
          </p>
          <p>Nairobi, Kenya</p>
        </div>

        <h2 className="closing__title" id="closing-title" data-reveal>
          <span className="closing__line">Let’s create spaces</span>{' '}
          <span className="closing__line">
            that make a <em>lasting</em>
          </span>{' '}
          <span className="closing__line">
            <em>impression</em>
            <span className="closing__period">.</span>
          </span>
        </h2>

        <div className="closing__foot">
          <p className="closing__copy" data-reveal style={{ '--reveal-delay': '80ms' }}>
            Whether you’re planning a new interior, looking for bespoke furniture or exploring a
            complete fit-out, we’d be glad to hear about your project.
          </p>
          <a
            className="closing__cta"
            href={CONTACT_PATH}
            data-reveal
            style={{ '--reveal-delay': '140ms' }}
          >
            <span>Start a conversation</span>
            <span className="closing__cta-arrow" aria-hidden="true">
              <ArrowIcon />
            </span>
          </a>
        </div>
      </div>
    </section>
  )
}
