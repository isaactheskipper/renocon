import Picture from '../Picture'
import { capabilities } from '../../data/about'

// SECTION 04 — Our Capabilities (reference 04): editorial numbered list.
// Oversized numbered rows, generous serif service names, thin separators,
// concise descriptions and small supporting photographs (always visible, so
// nothing depends on hover).
const thumbSizes = '(max-width: 639px) 96px, (max-width: 999px) 180px, 200px'

export default function Capabilities() {
  return (
    <section className="caps" aria-labelledby="caps-title">
      <div className="wrap">
        <div className="caps__top" data-reveal>
          <p className="eyebrow">
            <span className="eyebrow__mark" aria-hidden="true" />
            Our Capabilities
          </p>
          <p className="caps__range">From single pieces to complete interiors</p>
        </div>

        <div className="caps__head">
          <h2 className="caps__title" id="caps-title" data-reveal>
            A range of expertise. <em>One considered approach.</em>
          </h2>
          <p className="caps__intro" data-reveal style={{ '--reveal-delay': '90ms' }}>
            From individual bespoke pieces to complete interior environments, our capabilities
            bring together the skills and services needed to transform spaces.
          </p>
        </div>

        <ol className="caps__list">
          {capabilities.map((item, index) => (
            <li
              className="cap"
              key={item.n}
              data-reveal
              style={{ '--reveal-delay': `${index * 55}ms` }}
            >
              <span className="cap__num" aria-hidden="true">
                {item.n}
              </span>
              <h3 className="cap__name">{item.name}</h3>
              <p className="cap__copy">{item.copy}</p>
              <span className="cap__thumb" aria-hidden="true">
                <Picture slug={item.slug} sizes={thumbSizes} alt="" />
              </span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
