import ArrowIcon from '../ArrowIcon'
import { directory } from '../../data/services'

// SECTION 02 — Service directory: five aligned entries with number, name,
// short description and a directional link to the matching section below.
// The whole row is one link, so it is easy to scan and easy to tap.
export default function ServiceDirectory() {
  return (
    <section className="svc-dir" id="directory" aria-labelledby="svc-dir-title">
      <div className="wrap">
        <div className="svc-dir__layout">
          <header className="svc-dir__head" data-reveal>
            <p className="eyebrow">
              <span className="eyebrow__mark" aria-hidden="true" />
              Service directory
            </p>
            <h2 className="svc-dir__title" id="svc-dir-title">
              Five services. <em>One considered approach.</em>
            </h2>
            <p className="svc-dir__note">
              From a single room to a complete interior, each service is approached with the same
              care, precision and attention to detail.
            </p>
          </header>

          <ol className="svc-dir__list">
            {directory.map((item, index) => (
              <li
                className="svc-dir__row"
                key={item.n}
                data-reveal
                style={{ '--reveal-delay': `${index * 55}ms` }}
              >
                <a className="svc-dir__link" href={item.href}>
                  <span className="svc-dir__num">{item.n}</span>
                  <span className="svc-dir__name">{item.name}</span>
                  <span className="svc-dir__copy">{item.copy}</span>
                  <span className="svc-dir__arrow" aria-hidden="true">
                    <ArrowIcon direction="down" />
                  </span>
                </a>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  )
}
