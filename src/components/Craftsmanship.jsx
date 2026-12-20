import Picture from './Picture'

const notes = [
  {
    n: '01',
    title: 'Design',
    copy: 'A personal, bespoke approach to every brief — planned around your space and how you use it.',
  },
  {
    n: '02',
    title: 'Make',
    copy: 'Bespoke joinery and furniture alongside CNC-cut panel work, all made to fit.',
  },
  {
    n: '03',
    title: 'Fit',
    copy: 'Specialised craftsmen and selected specialist sub-contractors, coordinated through to installation.',
  },
]

export default function Craftsmanship() {
  return (
    <section className="craft" id="craft" aria-labelledby="craft-title">
      <div className="wrap">
        <div className="craft__head">
          <div data-reveal>
            <p className="eyebrow">
              <span className="eyebrow__mark" aria-hidden="true" />
              Craftsmanship
            </p>
            <h2 className="craft__title" id="craft-title">
              Made with precision.
              <br />
              <em>Built to last.</em>
            </h2>
          </div>
          <p className="craft__intro" data-reveal style={{ '--reveal-delay': '120ms' }}>
            Good interiors come down to how things are made and fitted. Our craftsmen work across
            joinery, furniture and CNC-cut detail, with specialist sub-contractors brought in where
            a job calls for them.
          </p>
        </div>

        <div className="craft__grid">
          <figure className="craft__fig craft__fig--primary" data-reveal="image">
            <Picture
              slug="sculpted-wall-panels"
              sizes="(max-width: 860px) 94vw, 62vw"
              alt="Close-up of sculpted cream wall panels showing the repeating CNC-cut relief pattern"
            />
          </figure>

          <div className="craft__side">
            <figure className="craft__fig" data-reveal="image" style={{ '--reveal-delay': '120ms' }}>
              <Picture
                slug="kitchen-peninsula"
                sizes="(max-width: 860px) 46vw, 34vw"
                alt="Kitchen peninsula in pale stone with oak shelving, a pendant light and a stone-clad island base"
              />
            </figure>
            <figure className="craft__fig" data-reveal="image" style={{ '--reveal-delay': '220ms' }}>
              <Picture
                slug="fitted-wardrobe"
                sizes="(max-width: 860px) 46vw, 34vw"
                alt="Inside a fitted wardrobe with oak shelving, hanging rails, shoe racks and folded clothes"
              />
            </figure>
          </div>
        </div>

        <ul className="craft__notes">
          {notes.map((note, index) => (
            <li key={note.n} data-reveal style={{ '--reveal-delay': `${index * 80}ms` }}>
              <p className="craft__note-num">{note.n}</p>
              <h3 className="craft__note-title">{note.title}</h3>
              <p className="craft__note-copy">{note.copy}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
