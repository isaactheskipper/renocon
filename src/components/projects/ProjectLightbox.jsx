import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { projectsImageBase } from '../../data/projects'
import { ProjectImage } from './MasonryGrid'

const pad = (value) => String(value).padStart(2, '0')

function ArrowIcon({ direction = 'next' }) {
  const d = direction === 'prev' ? 'M19 12H5m6-6-6 6 6 6' : 'M5 12h14m-6-6 6 6-6 6'
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">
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

export default function ProjectLightbox({ items, activeId, onChange, onClose }) {
  const dialogRef = useRef(null)
  const closeRef = useRef(null)
  const touchStart = useRef(null)
  const [viewport, setViewport] = useState(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
  }))

  useEffect(() => {
    const onResize = () => setViewport({ width: window.innerWidth, height: window.innerHeight })
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const index = useMemo(() => {
    const found = items.findIndex((project) => project.id === activeId)
    return found === -1 ? 0 : found
  }, [items, activeId])

  const item = items[index]
  const total = items.length

  const step = useCallback(
    (delta) => {
      if (total < 2) return
      const next = (index + delta + total) % total
      onChange(items[next].id)
    },
    [index, items, onChange, total],
  )

  // Lock the page, make the app underneath inert and move focus into the viewer.
  // The gutter padding keeps the layout from shifting when the page scrollbar
  // disappears behind the fixed viewer.
  useEffect(() => {
    const root = document.getElementById('root')
    const html = document.documentElement
    const body = document.body
    const scrollbar = window.innerWidth - html.clientWidth
    const previousPadding = body.style.paddingRight
    html.classList.add('lightbox-open')
    body.classList.add('lightbox-open')
    if (scrollbar > 0) body.style.paddingRight = `${scrollbar}px`
    root?.setAttribute('inert', '')
    const focusFrame = window.requestAnimationFrame(() =>
      closeRef.current?.focus({ preventScroll: true }),
    )
    return () => {
      window.cancelAnimationFrame(focusFrame)
      html.classList.remove('lightbox-open')
      body.classList.remove('lightbox-open')
      body.style.paddingRight = previousPadding
      root?.removeAttribute('inert')
    }
  }, [])

  // Escape closes; arrow keys browse; Tab stays inside the viewer.
  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
        return
      }
      if (event.key === 'ArrowRight') {
        event.preventDefault()
        step(1)
        return
      }
      if (event.key === 'ArrowLeft') {
        event.preventDefault()
        step(-1)
        return
      }
      if (event.key !== 'Tab') return
      const dialog = dialogRef.current
      if (!dialog) return
      const focusables = Array.from(dialog.querySelectorAll('button:not([disabled])'))
      if (!focusables.length) return
      const first = focusables[0]
      const last = focusables[focusables.length - 1]
      const active = document.activeElement
      if (event.shiftKey && (active === first || !dialog.contains(active))) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && (active === last || !dialog.contains(active))) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onClose, step])

  // Warm the adjacent full-size images so next / previous feels immediate.
  useEffect(() => {
    if (total < 2) return undefined
    const neighbours = [items[(index + 1) % total], items[(index - 1 + total) % total]]
    const preloads = neighbours.map((entry) => {
      const image = new Image()
      const largest = entry.widths[entry.widths.length - 1]
      image.src = `${projectsImageBase}/${entry.id}-${largest}.webp`
      return image
    })
    return () => {
      preloads.forEach((image) => {
        image.onload = null
      })
    }
  }, [index, items, total])

  if (!item) return null

  // Size the viewer image to fit the available stage, allowing a mild upscale
  // of the smaller source photographs without exceeding their quality ceiling.
  const compact = viewport.width <= 699
  const maxHeight = Math.max(220, viewport.height - (compact ? 196 : 170))
  const naturalRatio = item.width / item.height
  const displayWidth = Math.round(
    Math.min(viewport.width * 0.9, 1180, maxHeight * naturalRatio, item.width * 1.4),
  )
  const imageStyle = {
    width: `${displayWidth}px`,
    height: 'auto',
    maxWidth: 'none',
    maxHeight: `${maxHeight}px`,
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
    if (Math.abs(dx) > 46 && Math.abs(dx) > Math.abs(dy) * 1.3) {
      step(dx < 0 ? 1 : -1)
    }
  }

  return createPortal(
    <div
      className="lightbox"
      role="dialog"
      aria-modal="true"
      aria-label={`Image viewer: ${item.title}`}
      ref={dialogRef}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      <div className="lightbox__backdrop" aria-hidden="true" onClick={onClose} />

      <div className="lightbox__bar">
        <div className="lightbox__meta">
          <p className="lightbox__cat">{item.categoryLabel}</p>
          <p className="lightbox__title">{item.title}</p>
        </div>
        <p className="lightbox__count" aria-hidden="true">
          <span>{pad(index + 1)}</span>
          <i>/</i>
          {pad(total)}
        </p>
        <button
          ref={closeRef}
          type="button"
          className="lightbox__close"
          onClick={onClose}
          aria-label="Close image viewer"
        >
          <span className="lightbox__close-label">Close</span>
          <span className="lightbox__close-icon" aria-hidden="true" />
        </button>
      </div>

      <div className="lightbox__stage">
        <button
          type="button"
          className="lightbox__nav lightbox__nav--prev"
          onClick={() => step(-1)}
          aria-label="Previous image"
          disabled={total < 2}
        >
          <ArrowIcon direction="prev" />
        </button>

        <figure key={item.id} className="lightbox__figure">
          <ProjectImage
            item={item}
            sizes="(max-width: 700px) 90vw, 1180px"
            eager
            className="lightbox__picture"
            alt={item.alt}
            imgStyle={imageStyle}
          />
        </figure>

        <button
          type="button"
          className="lightbox__nav lightbox__nav--next"
          onClick={() => step(1)}
          aria-label="Next image"
          disabled={total < 2}
        >
          <ArrowIcon direction="next" />
        </button>
      </div>

      <p className="sr-only" aria-live="polite">
        {`Image ${index + 1} of ${total}: ${item.title} — ${item.categoryLabel}`}
      </p>
    </div>,
    document.body,
  )
}
