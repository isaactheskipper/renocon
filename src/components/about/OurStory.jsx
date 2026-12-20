import Picture from '../Picture'

// SECTION 02 — Our Story (reference 02): a full-width interior photograph as
// the stage, with an inset charcoal panel carrying the display heading,
// right-aligned lede and two supporting columns.
export default function OurStory() {
  return (
    <section className="story" aria-labelledby="story-title">
      <div className="story__stage">
        <div className="story__bg" data-reveal="image">
          <Picture
            slug="lounge-timber-panelling"
            sizes="100vw"
            alt="Lounge with floor-to-ceiling timber wall panelling, shelving and upholstered seating beside full-height windows"
          />
        </div>

        <div className="story__panel" data-reveal style={{ '--reveal-delay': '120ms' }}>
          <h2 className="story__title" id="story-title">
            <span>Experience built</span>{' '}
            <span>
              into <em>every detail</em>
              <span className="story__period">.</span>
            </span>
          </h2>

          <div className="story__meta">
            <p className="story__kicker">
              <span className="story__mark" aria-hidden="true" />
              Our Story
            </p>
            <p className="story__themes">Design · Manufacturing · Interior execution</p>
          </div>

          <p className="story__lede">
            Renocon has built its presence around the creation of thoughtfully designed interiors,
            bespoke furniture and quality joinery.
          </p>

          <div className="story__cols">
            <div className="story__col">
              <p>
                Over the years, the company has brought together design, manufacturing and interior
                execution to deliver spaces that balance visual appeal with everyday functionality.
              </p>
              <p>
                From the selection of materials to the precision of the final finish, our approach
                is guided by experience, careful workmanship and attention to detail.
              </p>
            </div>
            <div className="story__col story__col--creed">
              <p>
                We believe great spaces are not simply designed. They are carefully considered,
                skilfully made and built to serve the people who use them.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
