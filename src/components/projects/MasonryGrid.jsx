import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { projectsImageBase } from '../../data/projects'

// Column counts, gutters and slightly varied column widths, keyed on the
// measured width of the gallery itself (which sits inside the frame inset and
// gallery padding). This yields 6 columns at 1440, 5 at 1280 and 1024, 4 at
// 834, 3 on small tablets and 2 on phones. Matching weights keep the rhythm
// irregular without creating holes.
const LAYOUTS = [
  { max: 539, cols: 2, gap: 3, weights: [1.03, 0.97] },
  { max: 759, cols: 3, gap: 4, weights: [0.96, 1.08, 0.96] },
  { max: 949, cols: 4, gap: 4, weights: [0.92, 1.08, 0.98, 1.02] },
  { max: 1259, cols: 5, gap: 5, weights: [0.9, 1.08, 1.0, 1.1, 0.92] },
  { max: Infinity, cols: 6, gap: 5, weights: [0.88, 1.04, 0.96, 1.14, 0.94, 1.04] },
]

const GRID_SIZES =
  '(max-width: 599px) 50vw, (max-width: 799px) 34vw, (max-width: 999px) 25vw, (max-width: 1279px) 21vw, 19vw'

const round2 = (value) => Math.round(value * 100) / 100

function layoutConfig(width) {
  return LAYOUTS.find((layout) => width <= layout.max)
}

// Shortest-column masonry: each photograph goes to the currently shortest
// column, keeping the whole composition tightly packed at every width.
function computeLayout(items, width) {
  if (!width || !items.length) return { placed: [], height: 0 }
  const { cols, gap, weights } = layoutConfig(width)
  const available = width - gap * (cols - 1)
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0)

  let cursor = 0
  const columns = weights.map((weight) => {
    const w = round2((available * weight) / totalWeight)
    const column = { x: cursor, w }
    cursor += w + gap
    return column
  })
  // Absorb sub-pixel rounding drift in the last column so the outer edges stay flush.
  const last = columns[columns.length - 1]
  const drift = width - (last.x + last.w)
  if (Math.abs(drift) > 0.01) last.w = round2(last.w + drift)

  const heights = new Array(cols).fill(0)
  const placed = items.map((item) => {
    let target = 0
    for (let index = 1; index < cols; index += 1) {
      if (heights[index] < heights[target] - 0.5) target = index
    }
    const w = columns[target].w
    const h = round2(w / item.ratio)
    const box = { x: columns[target].x, y: heights[target], w, h }
    heights[target] += h + gap
    return box
  })

  return { placed, height: round2(Math.max(...heights) - gap) }
}

// Fires (id, 'ready' | 'failed') once a grid photograph has settled. Consumed
// by ProjectImage; ProjectLightbox renders ProjectImage without this provider
// and is left untouched.
const ImageReadinessContext = createContext(null)

/**
 * Responsive project photograph. WebP source with JPEG fallback; the grid
 * crops via object-fit with the focal position from the manifest, while the
 * lightbox passes no crop and shows the complete frame.
 *
 * Props stay compatible with ProjectLightbox. Readiness is tracked internally
 * and reported through ImageReadinessContext when one is provided.
 */
export function ProjectImage({ item, sizes, eager = false, className = '', alt = '', imgStyle }) {
  const largest = item.widths[item.widths.length - 1]
  const srcSet = (ext) =>
    item.widths.map((w) => `${projectsImageBase}/${item.id}-${w}.${ext} ${w}w`).join(', ')
  const register = useContext(ImageReadinessContext)
  const imgRef = useRef(null)

  useEffect(() => {
    const img = imgRef.current
    if (!img || !register) return undefined

    let settled = false
    const mark = (status) => {
      if (settled) return
      settled = true
      register(item.id, status)
    }

    const onLoad = async () => {
      try {
        if (typeof img.decode === 'function') {
          await img.decode()
        } else if (!img.complete || !img.naturalWidth) {
          return
        }
      } catch {
        mark('failed')
        return
      }
      mark('ready')
    }

    const onError = () => mark('failed')

    // Already complete (cache hit) before listeners attach — settle directly.
    if (img.complete && img.naturalWidth > 0) {
      void onLoad()
    } else {
      img.addEventListener('load', onLoad)
      img.addEventListener('error', onError)
    }

    return () => {
      img.removeEventListener('load', onLoad)
      img.removeEventListener('error', onError)
    }
    // imgRef is a stable ref (its .current is the persistent <img> element);
    // the effect only needs to re-run when the readiness register or the item
    // identity changes. `img` itself is scoped to this callback, not render.
  }, [register, item.id])

  return (
    <picture className={className}>
      <img
        ref={imgRef}
        src={`${projectsImageBase}/${item.id}-${largest}.jpg`}
        srcSet={srcSet('jpg')}
        sizes={sizes}
        alt={alt}
        width={item.width}
        height={item.height}
        loading={eager ? 'eager' : 'lazy'}
        fetchPriority={eager ? 'high' : undefined}
        decoding="async"
        draggable="false"
        style={{ objectPosition: item.position, ...imgStyle }}
      />
    </picture>
  )
}

export default function MasonryGrid({ items, onOpen, onBatchSettled }) {
  const gridRef = useRef(null)
  const [width, setWidth] = useState(0)
  const [settled, setSettled] = useState({ ready: new Set(), failed: new Set() })

  useLayoutEffect(() => {
    const element = gridRef.current
    if (!element) return undefined
    const measure = () => setWidth(round2(element.getBoundingClientRect().width))
    measure()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure)
      return () => window.removeEventListener('resize', measure)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const layout = useMemo(() => computeLayout(items, width), [items, width])
  const ready = width > 0

  const register = useCallback((id, status) => {
    setSettled((prev) => {
      const ready = new Set(prev.ready)
      const failed = new Set(prev.failed)
      ready.delete(id)
      failed.delete(id)
      if (status === 'ready') ready.add(id)
      else failed.add(id)
      return { ready, failed }
    })
  }, [])

  const isReady = (id) => settled.ready.has(id)
  const isFailed = (id) => settled.failed.has(id)

  // The initial visible batch: boxes whose top edge sits within the first
  // viewport height at initial layout. The loader lifts only once all of
  // these have settled (ready or failed), or the 4s cap in ProjectsGallery.
  const viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 0

  const viewportIds = useMemo(() => {
    if (!viewportHeight || !layout.placed.length) return []
    return layout.placed
      .filter((box) => box.y < viewportHeight && box.y + box.h > 0)
      .map((_, index) => items[index]?.id)
      .filter(Boolean)
  }, [layout, items, viewportHeight])

  const batchSettled =
    viewportIds.length > 0 && viewportIds.every((id) => isReady(id) || isFailed(id))

  const prevBatchSettled = useRef(batchSettled)
  useEffect(() => {
    if (prevBatchSettled.current === batchSettled) return
    prevBatchSettled.current = batchSettled
    if (batchSettled && typeof onBatchSettled === 'function') onBatchSettled()
  }, [batchSettled, onBatchSettled])

  return (
    <ImageReadinessContext.Provider value={register}>
      <div
        className="masonry"
        ref={gridRef}
        style={ready ? { height: `${layout.height}px` } : undefined}
      >
        {ready
          ? layout.placed.map((position, index) => {
              const item = items[index]
              const eager = index < 10
              return (
                <button
                  key={item.id}
                  type="button"
                  className="masonry__item"
                  data-ready={isReady(item.id) ? '' : undefined}
                  data-failed={isFailed(item.id) ? '' : undefined}
                  style={{
                    width: `${position.w}px`,
                    height: `${position.h}px`,
                    transform: `translate3d(${position.x}px, ${position.y}px, 0)`,
                    '--item-delay': `${Math.min(index, 12) * 26}ms`,
                    '--item-pos': item.position,
                  }}
                  onClick={(event) => onOpen(item.id, event.currentTarget)}
                  aria-label={`View ${item.categoryLabel} photograph: ${item.title}`}
                >
                  <ProjectImage item={item} sizes={GRID_SIZES} eager={eager} />
                  <span className="masonry__label" aria-hidden="true">
                    {item.categoryLabel}
                  </span>
                </button>
              )
            })
          : null}
      </div>
    </ImageReadinessContext.Provider>
  )
}
