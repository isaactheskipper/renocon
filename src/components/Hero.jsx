import { useLayoutEffect, useRef } from 'react'
import ArrowIcon from './ArrowIcon'
import Picture from './Picture'

const SUPPORT = ['Interior design', 'Custom-made furniture', 'Craftsmanship']

// The oversized RENOCON wordmark must fill the viewport edge to edge. Its
// rendered width depends on the font metrics, so measure once at a known size
// and scale the font-size to the available width (re-running after webfonts
// load and on resize).
function useFitWordmark() {
  const boxRef = useRef(null)
  const wordRef = useRef(null)

  useLayoutEffect(() => {
    const box = boxRef.current
    const word = wordRef.current
    if (!box || !word) return undefined

    let frame = 0
    let active = true

    const fit = () => {
      if (!active) return
      const target = box.getBoundingClientRect().width
      if (!target) return

      word.style.fontSize = '100px'
      word.style.marginLeft = '0px'
      const natural = word.getBoundingClientRect().width
      if (!natural) return

      let size = (target / natural) * 100
      word.style.fontSize = `${size}px`
      const actual = word.getBoundingClientRect().width
      if (actual > target) size *= target / actual

      // The advance box is edge to edge, but the R's left side bearing leaves
      // a small optical gap. Scale up by that bearing's share and pull the
      // text left so the ink itself meets both viewport edges.
      size *= 1.0098
      word.style.fontSize = `${size}px`
      word.style.marginLeft = `${-0.04414 * size}px`
    }

    const schedule = () => {
      window.cancelAnimationFrame(frame)
      frame = window.requestAnimationFrame(fit)
    }

    const refit = () => {
      fit()
      schedule()
    }

    fit()

    // Metrics change when the self-hosted DM Sans finishes loading; the first
    // measurement can happen against the fallback font, so refit explicitly.
    document.fonts?.ready.then(refit)
    document.fonts
      ?.load('1000 100px "DM Sans"', 'RENOCON')
      .then(refit)
      .catch(() => {})
    document.fonts?.addEventListener('loadingdone', refit)

    const observer = new ResizeObserver(schedule)
    observer.observe(box)
    window.addEventListener('resize', schedule)

    return () => {
      active = false
      window.cancelAnimationFrame(frame)
      observer.disconnect()
      window.removeEventListener('resize', schedule)
      document.fonts?.removeEventListener('loadingdone', refit)
    }
  }, [])

  return { boxRef, wordRef }
}

export default function Hero() {
  const { boxRef, wordRef } = useFitWordmark()

  return (
    <section className="hero" id="top" aria-labelledby="hero-title">
      <div className="hero__bg">
        <Picture
          slug="lounge-timber-panelling"
          sizes="100vw"
          alt="Lounge with floor-to-ceiling windows, warm timber wall panelling and grey armchairs arranged around low tables"
          eager
        />
      </div>
      <div className="hero__scrim" aria-hidden="true" />

      <div className="hero__content">
        <div className="hero__masthead">
          <h1 className="hero__title" id="hero-title">
            <span>Spaces crafted</span>
            <span>
              with <em>purpose</em>
              <span className="hero__period">.</span>
            </span>
          </h1>

          <div className="hero__intro">
            <p>
              Bespoke interiors, furniture and architectural fit-outs, thoughtfully made in
              Nairobi — from first drawing to finished space.
            </p>
            <a className="hero__link" href="#projects">
              <span>Explore our work</span>
              <span className="hero__link-arrow" aria-hidden="true">
                <ArrowIcon />
              </span>
            </a>
          </div>
        </div>

        <div className="hero__bottom">
          <ul className="hero__meta" aria-label="What we do">
            {SUPPORT.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>

          <div className="hero__wordmark" ref={boxRef} aria-hidden="true">
            <span className="hero__word" ref={wordRef}>
              RENOCON
            </span>
          </div>
        </div>
      </div>
    </section>
  )
}
