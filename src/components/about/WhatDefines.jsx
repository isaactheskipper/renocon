import Picture from '../Picture'
import { principles } from '../../data/about'

// SECTION 03 — What Defines Our Work (reference 03): dark charcoal canvas,
// oversized editorial heading, then an asymmetrical collage that pairs one
// dominant photograph with two smaller ones and three numbered principles.
const placement = ['primary', 'item', 'secondary', 'item', 'tertiary', 'item']

export default function WhatDefines() {
  return (
    <section className="defines" aria-labelledby="defines-title">
      <div className="wrap">
        <div className="defines__head">
          <div className="defines__head-main" data-reveal>
            <p className="eyebrow eyebrow--light">
              <span className="eyebrow__mark eyebrow__mark--red" aria-hidden="true" />
              What Defines Our Work
            </p>
            <h2 className="defines__title" id="defines-title">
              Thoughtful design. <em>Precise execution.</em> Lasting quality
              <span className="defines__period">.</span>
            </h2>
          </div>
          <div className="defines__intro" data-reveal style={{ '--reveal-delay': '90ms' }}>
            <p>
              Every project brings together a series of decisions, details and processes. We focus
              on getting each one right, from the initial design considerations to the final
              finish.
            </p>
          </div>
        </div>

        <div className="defines__collage">
          {principles.map((principle, index) => {
            const kind = placement[index * 2]
            const figIndex = index + 1
            return (
              <FragmentPair
                key={principle.n}
                principle={principle}
                index={index}
                figKind={kind}
              />
            )
          })}
        </div>
      </div>
    </section>
  )
}

// Each principle renders a figure followed by its numbered text block so the
// DOM order stays readable on mobile while CSS grid places the pieces
// asymmetrically on desktop.
function FragmentPair({ principle, index, figKind }) {
  return (
    <>
      <figure
        className={`defines__fig defines__fig--${figKind}`}
        data-reveal="image"
        style={{ '--reveal-delay': `${index * 70}ms` }}
      >
        <Picture slug={principle.slug} sizes={principle.sizes} alt={principle.alt} />
      </figure>
      <article
        className={`defines__item defines__item--${index + 1}`}
        data-reveal
        style={{ '--reveal-delay': `${120 + index * 60}ms` }}
      >
        <p className="defines__num">
          <span>{principle.n}</span>
          <span className="defines__num-dash" aria-hidden="true">
            —
          </span>
        </p>
        <h3 className="defines__name">{principle.title}</h3>
        <p className="defines__copy">{principle.copy}</p>
      </article>
    </>
  )
}
