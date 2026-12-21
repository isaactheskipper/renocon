// Inline SVG directional arrow used inside links and CTAs. Unicode arrows
// (↗, ↓) can render as colour emoji on iOS Safari, so the icons are drawn as
// minimal strokes instead. The 1em box scales with the surrounding font-size
// and `currentColor` makes each arrow inherit its label's colour.
const PATHS = {
  'up-right': 'M3.9 12.1 12.1 3.9M6.1 3.9h6v6',
  down: 'M8 3.9v8.2M5 9.1l3 3 3-3',
}

export default function ArrowIcon({ direction = 'up-right' }) {
  return (
    <svg
      className="arrow-icon"
      viewBox="0 0 16 16"
      width="1em"
      height="1em"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={PATHS[direction] ?? PATHS['up-right']} />
    </svg>
  )
}
