import { imageMeta } from '../data/images'

/**
 * Responsive picture: WebP source with optimised JPEG fallback.
 * Layout stability comes from CSS aspect-ratio containers + object-fit: cover.
 */
export default function Picture({ slug, sizes, alt, eager = false, className = '' }) {
  const base = import.meta.env.BASE_URL
  const widths = imageMeta[slug]
  const largest = widths[widths.length - 1]
  const toSet = (ext) => widths.map((w) => `${base}images/${slug}-${w}.${ext} ${w}w`).join(', ')

  return (
    <picture className={className}>
      <source type="image/webp" srcSet={toSet('webp')} sizes={sizes} />
      <img
        src={`${base}images/${slug}-${largest}.jpg`}
        srcSet={toSet('jpg')}
        sizes={sizes}
        alt={alt}
        loading={eager ? 'eager' : 'lazy'}
        fetchPriority={eager ? 'high' : undefined}
        decoding={eager ? 'sync' : 'async'}
        draggable="false"
      />
    </picture>
  )
}
