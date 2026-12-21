import ArrowIcon from './ArrowIcon'
import Picture from './Picture'

export default function About() {
  return (
    <section className="about" id="about" aria-labelledby="about-title">
      <div className="about__panel" data-reveal>
        <p className="eyebrow eyebrow--light">
          <span className="eyebrow__mark" aria-hidden="true" />
          About
        </p>
        <h2 className="about__title" id="about-title">
          Considered interiors, made for how you live and work.
        </h2>
        <div className="about__copy">
          <p>
            Renocon is a family-run, Nairobi-based interiors and joinery business. We work with
            clients to take a vision from first drawing to a finished space — kitchens, wardrobes,
            furniture, CNC-cut detail and complete interior fit-outs.
          </p>
          <p>
            Our team of specialised craftsmen and trusted specialist sub-contractors brings a
            personal, hands-on approach to every job, with much of our work coming through repeat
            clients and referrals.
          </p>
        </div>
        <a className="cta-link cta-link--light" href="#services">
          <span>Explore our services</span>
          <span className="cta-link__arrow" aria-hidden="true">
            <ArrowIcon />
          </span>
        </a>
      </div>

      <figure className="about__media" data-reveal="image">
        <Picture
          slug="joinery-alcove"
          sizes="(max-width: 860px) 100vw, 59vw"
          alt="Built-in oak joinery alcove with banquette seating, open shelving and a table in a bright play area"
        />
      </figure>
    </section>
  )
}
