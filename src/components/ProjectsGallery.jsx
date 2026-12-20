import { useCallback, useEffect, useRef, useState } from 'react'
import Picture from './Picture'
import { projects } from '../data/content'

const pad = (value) => String(value).padStart(2, '0')

function ArrowIcon({ direction = 'next' }) {
  const d =
    direction === 'prev'
      ? 'M19 12H5m6-6-6 6 6 6'
      : 'M5 12h14m-6-6 6 6-6 6'
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
      <path
        d={d}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export default function ProjectsGallery() {
  const [active, setActive] = useState(0)
  const count = projects.length
  const touchStart = useRef(null)
  const featureRef = useRef(null)
  const railRef = useRef(null)

  const go = useCallback(
    (target) => {
      setActive(((target % count) + count) % count)
    },
    [count],
  )

  // Keep the active thumbnail visible in the horizontal mobile rail
  // (scrolls the rail only — never the page).
  useEffect(() => {
    const rail = railRef.current
    if (!rail || rail.scrollWidth <= rail.clientWidth + 1) return
    const thumb = rail.children[active]
    if (!thumb) return
    const target = thumb.offsetLeft - (rail.clientWidth - thumb.clientWidth) / 2
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    rail.scrollTo({ left: Math.max(0, target), behavior: reduceMotion ? 'auto' : 'smooth' })
  }, [active])

  // Keep keyboard focus inside the gallery when a thumbnail button unmounts
  // (the desktop thumbnail set swaps the active slide out).
  const selectFromThumb = (index) => {
    go(index)
    featureRef.current?.focus({ preventScroll: true })
  }

  const onKeyDown = (event) => {
    if (event.key === 'ArrowRight') {
      event.preventDefault()
      go(active + 1)
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault()
      go(active - 1)
    } else if (event.key === 'Home') {
      event.preventDefault()
      go(0)
    } else if (event.key === 'End') {
      event.preventDefault()
      go(count - 1)
    }
  }

  const onTouchStart = (event) => {
    const touch = event.touches[0]
    touchStart.current = { x: touch.clientX, y: touch.clientY }
  }

  const onTouchEnd = (event) => {
    if (!touchStart.current) return
    const touch = event.changedTouches[0]
    const dx = touch.clientX - touchStart.current.x
    const dy = touch.clientY - touchStart.current.y
    touchStart.current = null
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      go(active + (dx < 0 ? 1 : -1))
    }
  }

  const current = projects[active]
  const floats = projects.map((project, index) => ({ ...project, index })).filter((project) => project.index !== active)

  return (
    <section className="projects" id="projects" aria-labelledby="projects-title">
      <div className="wrap">
        <div className="projects__head" data-reveal>
          <h2 className="eyebrow eyebrow--light projects__eyebrow" id="projects-title">
            <span className="eyebrow__mark eyebrow__mark--red" aria-hidden="true" />
            Selected projects
          </h2>
          <p className="projects__hint">Use ← → keys or select a thumbnail</p>
        </div>

        <div
          className="gallery"
          data-reveal
          style={{ '--reveal-delay': '140ms' }}
          onKeyDown={onKeyDown}
          onTouchStart={onTouchStart}
          onTouchEnd={onTouchEnd}
        >
          <div className="gallery__stage">
            <div className="gallery__feature" ref={featureRef} tabIndex={-1}>
              {projects.map((project, index) => (
                <figure
                  key={project.slug}
                  className={`gallery__slide${index === active ? ' is-active' : ''}`}
                  aria-hidden={index !== active}
                >
                  <Picture
                    slug={project.slug}
                    sizes={project.sizes}
                    alt={project.alt}
                    eager={index === 0}
                  />
                </figure>
              ))}

              <div className="gallery__shade" aria-hidden="true" />

              <div className="gallery__caption" key={`caption-${active}`}>
                <p className="gallery__cat">{current.category}</p>
                <p className="gallery__name">{current.title}</p>
              </div>

              <p className="gallery__count" aria-hidden="true">
                <span>{pad(active + 1)}</span>
                <i>/</i>
                {pad(count)}
              </p>

              <div className="gallery__controls">
                <button
                  type="button"
                  className="circle-btn"
                  onClick={() => go(active - 1)}
                  aria-label="Previous project"
                >
                  <ArrowIcon direction="prev" />
                </button>
                <button
                  type="button"
                  className="circle-btn"
                  onClick={() => go(active + 1)}
                  aria-label="Next project"
                >
                  <ArrowIcon direction="next" />
                </button>
              </div>
            </div>

            <div className="gallery__floats" role="group" aria-label="Choose a project">
              {floats.map((project, position) => (
                <button
                  key={project.slug}
                  type="button"
                  className={`gallery__float gallery__float--${position}`}
                  onClick={() => selectFromThumb(project.index)}
                  aria-label={`Show ${project.title} — ${project.category}`}
                >
                  <Picture slug={project.slug} sizes="(max-width: 1300px) 15vw, 220px" alt="" />
                </button>
              ))}
            </div>
          </div>

          <div className="gallery__rail" role="group" aria-label="Choose a project" ref={railRef}>
            {projects.map((project, index) => (
              <button
                key={project.slug}
                type="button"
                className={`gallery__thumb${index === active ? ' is-active' : ''}`}
                onClick={() => go(index)}
                aria-label={`Show ${project.title} — ${project.category}`}
                aria-current={index === active ? 'true' : undefined}
              >
                <Picture slug={project.slug} sizes="120px" alt="" />
              </button>
            ))}
          </div>

          <p className="sr-only" aria-live="polite">
            {`Project ${active + 1} of ${count}: ${current.title} — ${current.category}`}
          </p>
        </div>
      </div>
    </section>
  )
}
