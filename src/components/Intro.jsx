import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Picture from './Picture'

// Initial loading plate — a Renocon adaptation of the “Modernist” reference:
// a cream plate inset on the charcoal canvas with a centred `REN( )CON` mark.
// The first O is a parenthesised media slot: the hero photo chip swaps to a
// two-line micro-caption, the real hero photograph rises as a curtain inside
// the plate, then the plate opens to full-bleed and fades into the hero.
//
// The inline head script in index.html decides eligibility before first paint
// (home route, no deep-link hash, fresh session, motion allowed, no saveData)
// and adds `html.intro-pending` + `window.__renoconIntroPending`. React only
// claims the intro when that handshake is present, so a reload mid-intro (with
// the session flag already written) never replays it.

const SESSION_KEY = 'renocon:intro'

// Timeline (ms from mount). Total settled ≈ 1.48s, loader unmounts at 1.12s.
const CAPTION_AT = 160 // chip swaps to micro-caption
const RISE_AT = 260 // earliest curtain start (after image readiness check)
const RISE_LATEST_AT = 520 // hard cap: never wait longer than this for the photo
const RISE_MAX_MS = 700 // reference rise duration
const RISE_MIN_MS = 400 // compressed duration when the image starts late
const HANDOFF_AT = 960 // loader starts fading; hero UI reveal begins
const FADE_MS = 160 // loader fade
const FINISH_AT = 1480 // intro-reveal → intro-done, base hero rules restored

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

function prefersReducedMotion() {
  return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
}

function savesData() {
  return Boolean(navigator.connection?.saveData)
}

// Eligibility is decided once, from the pre-paint marker written by the inline
// head script. The marker is consumed (`claimed`) as soon as the effect starts
// so a remount (dev HMR, StrictMode re-run) cannot replay the intro.
function introEligible() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false
  const html = document.documentElement
  if (!html.classList.contains('intro-pending')) return false
  if (window.__renoconIntroPending !== true) return false
  if (prefersReducedMotion() || savesData()) return false
  return true
}

export default function Intro() {
  const [eligible] = useState(introEligible)
  const [visible, setVisible] = useState(true)
  const rootRef = useRef(null)

  useEffect(() => {
    const html = document.documentElement

    const settleHeroes = () => {
      // The settled state lives on the hero element (not <html>) so a
      // page-transition clone keeps it and a later home visit still gets the
      // normal hero entrance.
      document.querySelectorAll('.hero').forEach((hero) => hero.classList.add('intro-done'))
    }

    // Not eligible: make sure no stale pending class can keep the hero hidden.
    if (!eligible) {
      if (html.classList.contains('intro-pending')) {
        settleHeroes()
        html.classList.remove('intro-pending', 'intro-reveal')
      }
      return undefined
    }

    const node = rootRef.current
    const root = document.getElementById('root')
    if (!node) {
      // Should not happen, but never leave the page gated on a missing portal.
      settleHeroes()
      html.classList.remove('intro-pending', 'intro-reveal')
      return undefined
    }

    // Claim this page load and remember it for the rest of the browser session
    // (written at the start so a mid-intro reload does not replay it).
    window.__renoconIntroPending = 'claimed'
    try {
      window.sessionStorage.setItem(SESSION_KEY, '1')
    } catch {
      // Private / blocked storage: the in-memory marker still covers this load.
    }

    const startTime = performance.now()
    let cancelled = false
    let unlocked = false
    let stopped = false
    let riseStarted = false

    const timers = new Set()
    const cleanups = []

    const schedule = (delay, fn) => {
      const id = window.setTimeout(() => {
        timers.delete(id)
        if (!cancelled) fn()
      }, delay)
      timers.add(id)
      return id
    }

    // --- Root accessibility / scroll lock ---------------------------------
    const wasInert = Boolean(root?.inert)
    const prevAriaHidden = root?.getAttribute('aria-hidden') ?? null
    if (root) {
      root.inert = true
      root.setAttribute('aria-hidden', 'true')
    }

    const blockWheel = (event) => event.preventDefault()
    const blockTouch = (event) => event.preventDefault()
    const blockKey = (event) => {
      if (SCROLL_KEYS.has(event.key)) event.preventDefault()
    }
    document.addEventListener('wheel', blockWheel, { passive: false, capture: true })
    document.addEventListener('touchmove', blockTouch, { passive: false, capture: true })
    document.addEventListener('keydown', blockKey, true)

    const unlock = () => {
      if (unlocked) return
      unlocked = true
      document.removeEventListener('wheel', blockWheel, { capture: true })
      document.removeEventListener('touchmove', blockTouch, { capture: true })
      document.removeEventListener('keydown', blockKey, true)
      if (root) {
        root.inert = wasInert
        if (prevAriaHidden == null) root.removeAttribute('aria-hidden')
        else root.setAttribute('aria-hidden', prevAriaHidden)
      }
    }
    cleanups.push(unlock)

    // --- Abort on history navigation / bfcache / reduced-motion toggle ----
    const abort = () => {
      if (cancelled) return
      cancelled = true
      timers.forEach((id) => window.clearTimeout(id))
      timers.clear()
      node.classList.remove('is-caption', 'is-rising', 'is-unlocking', 'is-scrim', 'is-leaving')
      unlock()
      settleHeroes()
      html.classList.remove('intro-pending', 'intro-reveal')
      stopWatching()
      setVisible(false)
    }

    const onPageShow = (event) => {
      if (event.persisted) abort()
    }

    const reduceQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    const onReduceChange = (event) => {
      if (event.matches) abort()
    }

    const stopWatching = () => {
      if (stopped) return
      stopped = true
      window.removeEventListener('popstate', abort)
      window.removeEventListener('pageshow', onPageShow)
      reduceQuery?.removeEventListener?.('change', onReduceChange)
    }
    cleanups.push(stopWatching)

    window.addEventListener('popstate', abort)
    window.addEventListener('pageshow', onPageShow)
    reduceQuery?.addEventListener?.('change', onReduceChange)

    // --- Caption swap ------------------------------------------------------
    schedule(CAPTION_AT, () => node.classList.add('is-caption'))

    // --- Photo curtain rise (gated on image readiness, capped at 520ms) ----
    const curtainImg = node.querySelector('.intro__curtain img')

    const beginRise = () => {
      if (riseStarted || cancelled) return
      riseStarted = true
      const elapsed = performance.now() - startTime
      const riseAt = Math.max(RISE_AT, Math.min(RISE_LATEST_AT, elapsed))
      // Keep the seal aligned with the handoff even when the image starts late.
      const duration = Math.max(
        RISE_MIN_MS,
        Math.min(RISE_MAX_MS, HANDOFF_AT - riseAt),
      )
      node.style.setProperty('--intro-rise-dur', `${duration}ms`)
      node.classList.add('is-rising')
      schedule(Math.round(duration * 0.43), () => node.classList.add('is-unlocking'))
      schedule(Math.round(duration * 0.69), () => node.classList.add('is-scrim'))
    }

    schedule(RISE_AT, () => {
      if (!curtainImg || (curtainImg.complete && curtainImg.naturalWidth > 0)) {
        beginRise()
        return
      }

      let settled = false
      const onReady = () => {
        if (settled || cancelled) return
        settled = true
        window.clearTimeout(capId)
        timers.delete(capId)
        beginRise()
      }
      const capId = window.setTimeout(onReady, RISE_LATEST_AT - RISE_AT)
      timers.add(capId)

      curtainImg.addEventListener('load', onReady)
      curtainImg.addEventListener('error', onReady)
      cleanups.push(() => {
        curtainImg.removeEventListener('load', onReady)
        curtainImg.removeEventListener('error', onReady)
        window.clearTimeout(capId)
      })

      if (typeof curtainImg.decode === 'function') {
        curtainImg.decode().then(onReady).catch(() => {
          if (curtainImg.complete) onReady()
        })
      }
    })

    // --- Handoff: fade the loader while the hero UI reveals ---------------
    const finish = () => {
      stopWatching()
      // Settle the live hero (and any outgoing snapshot clone) before lifting
      // the global reveal gate so the base entrance cannot restart.
      settleHeroes()
      html.classList.remove('intro-reveal', 'intro-pending')
    }

    schedule(HANDOFF_AT, () => {
      node.classList.add('is-leaving')
      unlock()
      html.classList.remove('intro-pending')
      html.classList.add('intro-reveal')
      schedule(FADE_MS, () => setVisible(false))
      schedule(FINISH_AT - HANDOFF_AT, finish)
    })

    return () => {
      cancelled = true
      timers.forEach((id) => window.clearTimeout(id))
      timers.clear()
      cleanups.forEach((fn) => fn())
    }
  }, [eligible])

  if (!eligible || !visible) return null

  return createPortal(
    <div className="intro" ref={rootRef} aria-hidden="true">
      <div className="intro__stage">
        <div className="intro__plate">
          <p className="intro__mark">
            <span>REN</span>
            <span className="intro__paren">(</span>
            <span className="intro__slot">
              <Picture
                className="intro__chip"
                slug="lounge-timber-panelling"
                sizes="100vw"
                alt=""
                eager
              />
              <span className="intro__caption">
                <span className="intro__caption-line">Spaces crafted</span>
                <span className="intro__caption-serif">
                  with purpose<span className="intro__caption-dot">.</span>
                </span>
              </span>
            </span>
            <span className="intro__paren">)</span>
            <span>CON</span>
          </p>
        </div>
        <div className="intro__curtain">
          <Picture
            className="intro__photo"
            slug="lounge-timber-panelling"
            sizes="100vw"
            alt=""
            eager
          />
          <span className="intro__scrim" />
        </div>
      </div>
    </div>,
    document.body,
  )
}
