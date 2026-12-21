import { flushSync } from 'react-dom'
import { HOME_PATH } from '../data/content'

// Page transition modelled on the Habito reference:
// - outgoing page recedes (opacity 0.1, lifts 20svh, scales to 0.94)
// - a dark overlay fades in behind the incoming page
// - incoming page slides up from below the viewport
// All three run together with the reference easing (0.62, 0.05, 0.01, 0.99).
const TRANSITION_MS = 1000
const EASING = 'cubic-bezier(0.62, 0.05, 0.01, 0.99)'
const OUTGOING_SHIFT = 0.2
const OUTGOING_SCALE = 0.94
const OUTGOING_OPACITY = 0.1

const SCROLL_KEYS = new Set([
  'ArrowUp',
  'ArrowDown',
  'PageUp',
  'PageDown',
  'Home',
  'End',
  ' ',
  'Spacebar',
])

export function pageFromPathname(pathname) {
  const path = pathname.replace(/\/+$/, '')
  if (/\/about$/.test(path)) return 'about'
  if (/\/services$/.test(path)) return 'services'
  if (/\/projects$/.test(path)) return 'projects'
  if (/\/contact$/.test(path)) return 'contact'
  return 'home'
}

function normalisePath(pathname) {
  return pathname.replace(/\/index\.html$/, '/').replace(/\/+$/, '')
}

function isInternalPath(pathname, basePath) {
  const path = normalisePath(pathname)
  if (path === basePath) return true
  return ['/about', '/services', '/projects', '/contact'].some(
    (route) => path === `${basePath}${route}`,
  )
}

function targetScrollY(hash) {
  if (hash && hash.length > 1) {
    const id = decodeURIComponent(hash.slice(1))
    const target = document.getElementById(id)
    if (target) {
      const marginTop = Number.parseFloat(getComputedStyle(target).scrollMarginTop) || 0
      const top = target.getBoundingClientRect().top + window.scrollY - marginTop
      return Math.max(0, Math.round(top))
    }
  }
  return 0
}

function scrollToHashOrTop(hash) {
  if (hash && hash.length > 1) {
    const id = decodeURIComponent(hash.slice(1))
    const target = document.getElementById(id)
    if (target) {
      target.scrollIntoView({ behavior: 'instant', block: 'start' })
      return
    }
  }
  window.scrollTo({ top: 0, behavior: 'instant' })
}

export function initPageTransitions({ setPage, getPage }) {
  const root = document.getElementById('root')
  if (!root) return { destroy() {} }

  const html = document.documentElement
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  const previousScrollRestoration = history.scrollRestoration
  try {
    history.scrollRestoration = 'manual'
  } catch {
    // Older browsers may not expose scrollRestoration; navigation still works.
  }

  let active = null
  let transitioning = false

  const basePath = () => normalisePath(new URL(HOME_PATH, window.location.href).pathname)

  function restoreRoot(record) {
    if (record.wrapper && root.parentNode === record.wrapper) {
      if (record.nextSibling && record.nextSibling.parentNode === record.parent) {
        record.parent.insertBefore(root, record.nextSibling)
      } else {
        record.parent.appendChild(root)
      }
    }
    record.spacer?.remove()
    if (record.prevRootStyle == null) root.removeAttribute('style')
    else root.setAttribute('style', record.prevRootStyle)
    root.inert = record.wasInert
  }

  function cleanupActive(record) {
    record.animations.forEach((animation) => {
      try {
        animation.cancel()
      } catch {
        // Already finished.
      }
    })
    html.classList.remove('is-transitioning')
    restoreRoot(record)
    record.wrapper?.remove()
    record.layer.remove()
  }

  function finishActive() {
    const record = active
    if (!record) return
    active = null
    transitioning = false

    record.animations.forEach((animation) => {
      try {
        animation.cancel()
      } catch {
        // Already finished.
      }
    })
    html.classList.remove('is-transitioning')
    restoreRoot(record)
    window.scrollTo({ top: record.targetY, behavior: 'instant' })
    record.wrapper?.remove()
    record.layer.remove()
  }

  function abortActive() {
    const record = active
    if (!record) return
    active = null
    transitioning = false
    cleanupActive(record)
    window.scrollTo({ top: record.targetY, behavior: 'instant' })
  }

  function startAnimated({ nextPage, hash }) {
    transitioning = true
    const scrollY = window.scrollY
    const viewportH = window.innerHeight
    const parent = root.parentNode
    const nextSibling = root.nextSibling
    const prevRootStyle = root.getAttribute('style')
    const wasInert = root.inert

    // 1. Snapshot the outgoing page so it can recede while the new page mounts.
    const layer = document.createElement('div')
    layer.className = 'page-transition'
    layer.setAttribute('aria-hidden', 'true')

    const outgoing = document.createElement('div')
    outgoing.className = 'page-transition__outgoing'
    outgoing.inert = true

    const inner = document.createElement('div')
    inner.className = 'page-transition__outgoing-inner'
    inner.style.top = `${-scrollY}px`

    const clone = root.cloneNode(true)
    clone.removeAttribute('id')
    clone.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'))
    clone.querySelectorAll('.mobile-menu.is-open').forEach((el) => el.classList.remove('is-open'))
    inner.appendChild(clone)
    outgoing.appendChild(inner)

    const overlay = document.createElement('div')
    overlay.className = 'page-transition__overlay'

    layer.appendChild(outgoing)
    layer.appendChild(overlay)
    document.body.appendChild(layer)
    html.classList.add('is-transitioning')

    // 2. Render the destination page and work out where it should be scrolled.
    flushSync(() => setPage(nextPage))
    const targetY = targetScrollY(hash)

    // Keep the document height (and therefore the scrollbar gutter) unchanged
    // while the real root is moved into the fixed incoming layer. Without this
    // the body collapses, classic scrollbars vanish and the layout widens by
    // their width mid-transition.
    const docHeight = document.documentElement.scrollHeight
    const spacer = document.createElement('div')
    spacer.className = 'page-transition__spacer'
    spacer.setAttribute('aria-hidden', 'true')
    spacer.style.height = `${docHeight}px`
    document.body.appendChild(spacer)

    // 3. Mount the destination page in a clipped viewport layer and slide it in.
    const wrapper = document.createElement('div')
    wrapper.className = 'page-transition__incoming'
    wrapper.style.transform = `translate3d(0, ${viewportH}px, 0)`
    document.body.appendChild(wrapper)

    root.style.position = 'absolute'
    root.style.top = `${-targetY}px`
    root.style.left = '0'
    root.style.width = '100%'
    root.style.margin = '0'
    root.inert = true
    wrapper.appendChild(root)

    const timing = { duration: TRANSITION_MS, easing: EASING, fill: 'forwards' }
    const animations = [
      overlay.animate([{ opacity: 0 }, { opacity: 1 }], timing),
      outgoing.animate(
        [
          { transform: 'translate3d(0, 0, 0) scale(1)', opacity: 1 },
          {
            transform: `translate3d(0, ${-OUTGOING_SHIFT * viewportH}px, 0) scale(${OUTGOING_SCALE})`,
            opacity: OUTGOING_OPACITY,
          },
        ],
        timing,
      ),
      wrapper.animate(
        [
          { transform: `translate3d(0, ${viewportH}px, 0)` },
          { transform: 'translate3d(0, 0, 0)' },
        ],
        timing,
      ),
    ]

    const record = {
      animations,
      layer,
      wrapper,
      spacer,
      parent,
      nextSibling,
      prevRootStyle,
      wasInert,
      targetY,
    }
    active = record

    Promise.all(animations.map((animation) => animation.finished.catch(() => null))).then(() => {
      if (active !== record) return
      finishActive()
    })
  }

  function navigate({ href, nextPage, hash, push }) {
    if (transitioning) return

    if (push) {
      history.pushState({ renoconPage: nextPage }, '', href)
    }

    if (reducedMotion.matches) {
      flushSync(() => setPage(nextPage))
      scrollToHashOrTop(hash)
      return
    }

    startAnimated({ nextPage, hash })
  }

  function onClick(event) {
    if (event.defaultPrevented) return
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return

    const target = event.target instanceof Element ? event.target.closest('a[href]') : null
    if (!target) return
    if (target.target && target.target !== '_self') return
    if (target.hasAttribute('download')) return

    const rawHref = target.getAttribute('href')
    if (!rawHref || rawHref.startsWith('#')) return

    let url
    try {
      url = new URL(target.href, window.location.href)
    } catch {
      return
    }
    if (url.origin !== window.location.origin) return
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return
    if (!isInternalPath(url.pathname, basePath())) return

    const currentPath = normalisePath(window.location.pathname)
    const destinationPath = normalisePath(url.pathname)

    if (destinationPath === currentPath) {
      // Same page: preserve native hash scrolling, and avoid reloading when
      // a link simply points back at the page already on screen.
      if (url.hash) return
      event.preventDefault()
      if (transitioning) return
      window.scrollTo({ top: 0, behavior: reducedMotion.matches ? 'auto' : 'smooth' })
      return
    }

    event.preventDefault()
    if (transitioning) return

    navigate({
      href: `${url.pathname}${url.search}${url.hash}`,
      nextPage: pageFromPathname(url.pathname),
      hash: url.hash,
      push: true,
    })
  }

  function onPopState() {
    const nextPage = pageFromPathname(window.location.pathname)
    const currentPage = getPage()

    if (nextPage === currentPage && !active) {
      const hash = window.location.hash
      if (hash) scrollToHashOrTop(hash)
      else window.scrollTo({ top: 0, behavior: 'instant' })
      return
    }

    if (active) abortActive()
    navigate({
      href: `${window.location.pathname}${window.location.search}${window.location.hash}`,
      nextPage,
      hash: window.location.hash,
      push: false,
    })
  }

  const onWheel = (event) => {
    if (transitioning) event.preventDefault()
  }
  const onTouchMove = (event) => {
    if (transitioning) event.preventDefault()
  }
  const onKeyDown = (event) => {
    if (transitioning && SCROLL_KEYS.has(event.key)) event.preventDefault()
  }

  document.addEventListener('click', onClick)
  window.addEventListener('popstate', onPopState)
  window.addEventListener('wheel', onWheel, { passive: false, capture: true })
  window.addEventListener('touchmove', onTouchMove, { passive: false, capture: true })
  window.addEventListener('keydown', onKeyDown, true)

  return {
    destroy() {
      document.removeEventListener('click', onClick)
      window.removeEventListener('popstate', onPopState)
      window.removeEventListener('wheel', onWheel, { capture: true })
      window.removeEventListener('touchmove', onTouchMove, { capture: true })
      window.removeEventListener('keydown', onKeyDown, true)
      if (active) abortActive()
      try {
        history.scrollRestoration = previousScrollRestoration
      } catch {
        // Ignore.
      }
    },
  }
}
