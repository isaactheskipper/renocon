import { useCallback, useMemo, useRef, useState } from 'react'
import { projectCategories, projects } from '../../data/projects'
import MasonryGrid from './MasonryGrid'
import ProjectLightbox from './ProjectLightbox'

export default function ProjectsGallery() {
  const [filter, setFilter] = useState('all')
  const [lightboxId, setLightboxId] = useState(null)
  const triggerRef = useRef(null)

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
        <MasonryGrid key={filter} items={items} onOpen={openLightbox} />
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
