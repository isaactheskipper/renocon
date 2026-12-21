import { useState } from 'react'
import ArrowIcon from './ArrowIcon'
import Picture from './Picture'
import { services } from '../data/content'

export default function Services() {
  const [active, setActive] = useState(0)
  const current = services[active]

  return (
    <section className="services" id="services" aria-labelledby="services-title">
      <div className="wrap">
        <div className="services__head" data-reveal>
          <p className="eyebrow">
            <span className="eyebrow__mark" aria-hidden="true" />
            Services
          </p>
          <h2 className="services__title" id="services-title">
            What we <em>create</em>
            <span className="services__period">.</span>
          </h2>
        </div>

        <div className="services__layout">
          <ul className="services__list" aria-label="Our services">
            {services.map((service, index) => (
              <li key={service.slug} data-reveal style={{ '--reveal-delay': `${index * 45}ms` }}>
                <button
                  type="button"
                  className={`service${index === active ? ' is-active' : ''}`}
                  onPointerEnter={(event) => {
                    if (event.pointerType === 'mouse') setActive(index)
                  }}
                  onFocus={() => setActive(index)}
                  onClick={() => setActive(index)}
                  aria-pressed={index === active}
                >
                  <span className="service__thumb" aria-hidden="true">
                    <Picture slug={service.slug} sizes="76px" alt="" />
                  </span>
                  <span className="service__num" aria-hidden="true">
                    {service.n}
                  </span>
                  <span className="service__name">{service.name}</span>
                  <span className="service__copy">{service.copy}</span>
                  <span className="service__arrow" aria-hidden="true">
                    <ArrowIcon />
                  </span>
                </button>
              </li>
            ))}
          </ul>

          <div className="services__preview" aria-hidden="true" data-reveal="image">
            {services.map((service, index) => (
              <figure
                key={service.slug}
                className={`services__frame${index === active ? ' is-active' : ''}`}
              >
                <Picture slug={service.slug} sizes={service.sizes} alt="" />
              </figure>
            ))}
            <div className="services__tag" key={`tag-${active}`}>
              <span className="services__tag-dot" />
              {current.name}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
