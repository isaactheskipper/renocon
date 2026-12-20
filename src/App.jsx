import { useEffect } from 'react'
import HomePage from './pages/HomePage'
import AboutPage from './pages/AboutPage'
import ServicesPage from './pages/ServicesPage'
import ProjectsPage from './pages/ProjectsPage'

// The site has four server-backed URLs: `/` (homepage), `/about`, `/services`
// and `/projects`. Navigation uses regular links, so direct visits, refreshes
// and the back / forward buttons all work without a client-side router
// dependency.
function pageFromLocation() {
  const path = window.location.pathname.replace(/\/+$/, '')
  if (/\/about$/.test(path)) return 'about'
  if (/\/services$/.test(path)) return 'services'
  if (/\/projects$/.test(path)) return 'projects'
  return 'home'
}

const META = {
  home: {
    title: 'Renocon Ltd — Spaces crafted with purpose | Homepage redesign concept',
    description:
      'Private homepage redesign concept for Renocon Ltd — bespoke interiors, joinery, furniture and architectural fit-outs in Nairobi, Kenya.',
  },
  about: {
    title: 'About — Renocon Ltd | Redesign concept',
    description:
      'About the Renocon redesign concept: our story, what defines our work, our capabilities and how to start a conversation.',
  },
  services: {
    title: 'Services — Renocon Ltd | Redesign concept',
    description:
      'Services overview for the Renocon redesign concept — bespoke kitchens, fitted wardrobes, CNC services, custom furniture and interior fit-outs in Nairobi, Kenya.',
  },
  projects: {
    title: 'Projects — Renocon Ltd | Redesign concept',
    description:
      'Projects gallery for the Renocon redesign concept — kitchens, wardrobes, CNC services and office furniture photographed across completed work.',
  },
}

export default function App() {
  const page = pageFromLocation()

  useEffect(() => {
    const meta = META[page] ?? META.home
    document.title = meta.title
    document.querySelector('meta[name="description"]')?.setAttribute('content', meta.description)

    // Restrained scroll reveals: add .is-inview once each element enters the viewport.
    const elements = Array.from(document.querySelectorAll('[data-reveal]'))
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    if (reduceMotion || !('IntersectionObserver' in window)) {
      elements.forEach((element) => element.classList.add('is-inview'))
      return undefined
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-inview')
            observer.unobserve(entry.target)
          }
        })
      },
      { threshold: 0.1, rootMargin: '0px 0px -6% 0px' },
    )

    elements.forEach((element) => observer.observe(element))

    // Cross-page links such as `/#projects` arrive before React has mounted
    // the target section, so the browser's native fragment scroll misses it.
    // Retry once the page is on screen (respecting scroll-margin-top).
    let hashFrame
    const hash = window.location.hash
    if (hash.length > 1) {
      const id = decodeURIComponent(hash.slice(1))
      hashFrame = window.requestAnimationFrame(() => {
        document.getElementById(id)?.scrollIntoView({ behavior: 'instant', block: 'start' })
      })
    }

    return () => {
      window.cancelAnimationFrame(hashFrame)
      observer.disconnect()
    }
  }, [page])

  if (page === 'about') return <AboutPage />
  if (page === 'services') return <ServicesPage />
  if (page === 'projects') return <ProjectsPage />
  return <HomePage />
}
