import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { projectCategories, projects } from '../../data/projects'
import MasonryGrid from './MasonryGrid'
import ProjectLightbox from './ProjectLightbox'

const READY_KEY = 'renocon:projects:ready'
const LOADER_CAP_MS = 4000
const LOADER_FADE_MS = 600
const LOADER_MIN_VISIBLE_MS = 700 // the loader always reads as a designed moment

export default function ProjectsGallery() {
  const [filter, setFilter] = useState('all')
  const [lightboxId, setLightboxId] = useState(null)
  const triggerRef = useRef(null)
  const [batchSettled, setBatchSettled] = useState(false)
  const [loadCapped, setLoadCapped] = useState(false)
  const [minElapsed, setMinElapsed] = useState(false)
  const [showLoader, setShowLoader] = useState(() => {
    if (typeof sessionStorage === 'undefined') return true
    return sessionStorage.getItem(READY_KEY) !== '1'
  })
  const [dismissing, setDismissing] = useState(false)

  const items = useMemo(
    () => (filter === 'all' ? projects : projects.filter((project) => project.category === filter)),
    [filter],
  )

  const openLightbox = useCallback((id, trigger) => {
    triggerRef.current = trigger
    setLightboxId(id)
  }, [])

  const closeLightbox = useCallback(() => {
    setLightboxId(null)
    const trigger = triggerRef.current
    window.requestAnimationFrame(() => {
      if (trigger && document.contains(trigger)) trigger.focus({ preventScroll: true })
    })
  }, [])

  const handleFilter = (id) => {
    if (id === filter) return
    setFilter(id)
    setLightboxId(null)
  }

  const activeCategory = projectCategories.find((category) => category.id === filter)

  const handleBatchSettled = useCallback(() => {
    setBatchSettled(true)
    try {
      sessionStorage.setItem(READY_KEY, '1')
    } catch {}
  }, [])

  // 4s cap on the initial-batch wait: slow or nonessential images must never
  // block the reveal indefinitely. The guard is `showLoader` alone: it already
  // encodes the session-skip decision from mount, and re-reading sessionStorage
  // mid-visit would tear these timers down when the ready flag is written.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!showLoader) return undefined
    const timer = setTimeout(() => setLoadCapped(true), LOADER_CAP_MS)
    return () => clearTimeout(timer)
  }, [showLoader])

  // Minimum visible duration: even when the initial batch settles instantly
  // (warm cache), the loader stays on screen for LOADER_MIN_VISIBLE_MS so it
  // reads as a deliberate branded moment rather than a flash.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!showLoader) return undefined
    const timer = setTimeout(() => setMinElapsed(true), LOADER_MIN_VISIBLE_MS)
    return () => clearTimeout(timer)
  }, [showLoader])

  // Dismiss the loader once the minimum visible duration has elapsed AND the
  // initial batch has settled or the cap fired. Fades out, then unmounts and
  // marks the session as ready.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!showLoader) return undefined
    if (!minElapsed) return undefined
    if (!batchSettled && !loadCapped) return undefined
    setDismissing(true)
    const timer = setTimeout(() => {
      setShowLoader(false)
      try {
        sessionStorage.setItem(READY_KEY, '1')
      } catch {}
    }, LOADER_FADE_MS)
    return () => clearTimeout(timer)
  }, [showLoader, batchSettled, loadCapped, minElapsed])

  return (
    <section className="projects-page" aria-labelledby="projects-page-title">
      <div className="projects-page__head">
        <div className="projects-page__heading">
          <p className="eyebrow projects-page__eyebrow">
            <span className="eyebrow__mark projects-page__mark" aria-hidden="true" />
            Selected work
          </p>
          <h1 className="projects-page__title" id="projects-page-title">
            Projects
          </h1>
        </div>

        <div className="projects-page__filters" role="group" aria-label="Filter projects by category">
          {projectCategories.map((category) => (
            <button
              key={category.id}
              type="button"
              className={`projects-page__filter${filter === category.id ? ' is-active' : ''}`}
              aria-pressed={filter === category.id}
              onClick={() => handleFilter(category.id)}
            >
              {category.label}
            </button>
          ))}
        </div>
      </div>

      <div className="projects-page__gallery">
        {showLoader && (
          <GalleryLoader dismissing={dismissing} />
        )}
        <MasonryGrid
          key={filter}
          items={items}
          onOpen={openLightbox}
          onBatchSettled={handleBatchSettled}
        />
      </div>

      <p className="sr-only" aria-live="polite">
        {filter === 'all'
          ? `Showing all ${items.length} photographs`
          : `Showing ${items.length} photographs in ${activeCategory?.label}`}
      </p>

      {lightboxId ? (
        <ProjectLightbox
          items={items}
          activeId={lightboxId}
          onChange={setLightboxId}
          onClose={closeLightbox}
        />
      ) : null}
    </section>
  )
}

/**
 * Branded loading overlay for the projects gallery. Renocon palette only:
 * #100e0c background, cream #f2ece1 DM Sans eyebrow, red #e5322c indicator.
 * No spinning circle — a breathing red dot with a faint expanding ring.
 */
function GalleryLoader({ dismissing }) {
  return (
    <div
      className="projects-page__loader"
      data-dismissing={dismissing ? '' : undefined}
      aria-label="Loading selected work"
      aria-busy="true"
    >
      <div className="projects-page__loader-inner">
        <p className="eyebrow projects-page__loader-eyebrow">Selected work</p>
        <div className="projects-page__indicator" aria-hidden="true">
          <div className="projects-page__indicator-dot" aria-hidden="true" />
          <div className="projects-page__indicator-ring" aria-hidden="true" />
        </div>
      </div>
    </div>
  )
}
