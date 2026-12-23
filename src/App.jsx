import { useEffect, useRef, useState } from 'react'
import HomePage from './pages/HomePage'
import AboutPage from './pages/AboutPage'
import ServicesPage from './pages/ServicesPage'
import ProjectsPage from './pages/ProjectsPage'
import ContactPage from './pages/ContactPage'
import BuilderPage from './pages/BuilderPage'
import QuotePage from './pages/QuotePage'
import AdminPage from './pages/AdminPage'
import Intro from './components/Intro'
import { initPageTransitions, pageFromPathname } from './lib/pageTransitions'

// The site has five server-backed URLs: `/` (homepage), `/about`, `/services`,
// `/projects` and `/contact`. Navigation uses regular links, so direct visits,
// refreshes and the back / forward buttons all work without a client-side
// router dependency. Internal page changes are enhanced in place with a page
// transition; the URL and browser history stay authoritative.
//
// The Project Builder (`/builder`), quotation confirmation (`/quote?ref=…`)
// and admin dashboard (`/admin`) are standalone application surfaces rendered
// outside the site page-transition layer.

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
  contact: {
    title: 'Contact — Renocon Ltd | Redesign concept',
    description:
      'Contact the Renocon redesign concept about kitchens, wardrobes, CNC services, furniture, interior fit-outs and bespoke joinery in Nairobi, Kenya.',
  },
  builder: {
    title: 'Project Builder — Indicative estimate | Renocon',
    description:
      'Configure kitchens, wardrobes, CNC services, furniture and interior fit-outs and request a formal quotation from Renocon.',
  },
  quote: {
    title: 'Quotation request received — Renocon',
    description: 'Your Renocon quotation request has been received.',
  },
  admin: {
    title: 'Quotation dashboard — Renocon',
    description: 'Protected Renocon Project Builder quotation dashboard.',
  },
}

function routeFromLocation() {
  const rawBase = import.meta.env.BASE_URL || '/'
  const basePath = rawBase.startsWith('/') ? rawBase.replace(/\/+$/, '') : ''
  let path = window.location.pathname.replace(/\/index\.html$/, '/').replace(/\/+$/, '')
  if (basePath && path.toLowerCase().startsWith(basePath.toLowerCase())) {
    path = path.slice(basePath.length) || '/'
  }
  if (path === '/builder') return { name: 'builder' }
  if (path === '/admin') return { name: 'admin' }
  if (path === '/quote') {
    return {
      name: 'quote',
      reference: new URLSearchParams(window.location.search).get('ref') || '',
    }
  }
  return { name: 'site', page: pageFromPathname(window.location.pathname) }
}

export default function App() {
  const [route, setRoute] = useState(() => routeFromLocation())
  const initialWasSiteRef = useRef(route.name === 'site')
  const page = route.name === 'site' ? route.page : null
  const pageRef = useRef(page)
  pageRef.current = page

  useEffect(() => {
    if (!initialWasSiteRef.current) return undefined
    const controller = initPageTransitions({
      setPage: (nextPage) =>
        setRoute((current) =>
          current.name === 'site' && current.page === nextPage ? current : { name: 'site', page: nextPage },
        ),
      getPage: () => pageRef.current,
    })
    return () => controller.destroy()
  }, [])

  useEffect(() => {
    const onPopState = () => setRoute(routeFromLocation())
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  useEffect(() => {
    const meta = META[route.name === 'site' ? page : route.name] ?? META.home
    document.title = meta.title
    document.querySelector('meta[name="description"]')?.setAttribute('content', meta.description)
  }, [route.name, page])

  useEffect(() => {
    if (route.name !== 'site') {
      window.scrollTo({ top: 0, behavior: 'instant' })
      return undefined
    }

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
    const isTransitioning = document.documentElement.classList.contains('is-transitioning')
    if (hash.length > 1 && !isTransitioning) {
      const id = decodeURIComponent(hash.slice(1))
      hashFrame = window.requestAnimationFrame(() => {
        document.getElementById(id)?.scrollIntoView({ behavior: 'instant', block: 'start' })
      })
    }

    return () => {
      window.cancelAnimationFrame(hashFrame)
      observer.disconnect()
    }
  }, [page, route.name])

  if (route.name === 'builder') return <BuilderPage onRoute={setRoute} />
  if (route.name === 'quote') return <QuotePage reference={route.reference} onRoute={setRoute} />
  if (route.name === 'admin') return <AdminPage />

  return (
    <>
      <Intro />
      {page === 'about' ? (
        <AboutPage />
      ) : page === 'services' ? (
        <ServicesPage />
      ) : page === 'projects' ? (
        <ProjectsPage />
      ) : page === 'contact' ? (
        <ContactPage />
      ) : (
        <HomePage />
      )}
    </>
  )
}
