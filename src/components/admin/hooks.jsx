import { useEffect, useRef, useState } from 'react'

export function useReducedMotion() {
  const [reduced, setReduced] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  })

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined
    const query = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = (event) => setReduced(event.matches)
    query.addEventListener?.('change', onChange)
    return () => query.removeEventListener?.('change', onChange)
  }, [])

  return reduced
}

// Smoothly animates from the previously displayed value to the next one.
// Returns the target straight away when reduced motion is requested.
export function useCountUp(target, duration = 700) {
  const numericTarget = Number.isFinite(Number(target)) ? Number(target) : 0
  const reduced = useReducedMotion()
  const [display, setDisplay] = useState(reduced ? numericTarget : 0)
  const displayRef = useRef(reduced ? numericTarget : 0)

  useEffect(() => {
    if (reduced) {
      displayRef.current = numericTarget
      setDisplay(numericTarget)
      return undefined
    }

    const from = displayRef.current
    if (from === numericTarget) {
      setDisplay(numericTarget)
      return undefined
    }

    let frame
    const started = performance.now()
    const tick = (now) => {
      const progress = Math.min(1, (now - started) / duration)
      const eased = 1 - Math.pow(1 - progress, 3)
      const next = from + (numericTarget - from) * eased
      displayRef.current = next
      setDisplay(next)
      if (progress < 1) {
        frame = requestAnimationFrame(tick)
      } else {
        displayRef.current = numericTarget
        setDisplay(numericTarget)
      }
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [numericTarget, duration, reduced])

  return display
}

export function AnimatedNumber({ value, format, duration = 700, className = '' }) {
  const display = useCountUp(value, duration)
  const text = format ? format(display) : Math.round(display).toLocaleString('en-KE')
  return <span className={className}>{text}</span>
}

// Tracks an element's rendered width so SVG charts can draw at true pixel
// sizes (crisp, unscaled labels) instead of stretching a fixed viewBox.
export function useElementWidth(ref, fallback = 600) {
  const [width, setWidth] = useState(fallback)

  useEffect(() => {
    const element = ref.current
    if (!element) return undefined
    const measure = () => {
      const next = Math.round(element.getBoundingClientRect().width)
      if (next > 0) setWidth(next)
    }
    measure()

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure)
      return () => window.removeEventListener('resize', measure)
    }

    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref])

  return width
}
