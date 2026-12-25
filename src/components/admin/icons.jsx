// Minimal inline icon set for the admin dashboard. Stroke-based, 24px grid,
// inherits colour from the surrounding text.

const PATHS = {
  overview: (
    <>
      <rect x="3.5" y="3.5" width="7" height="7" rx="1.8" />
      <rect x="13.5" y="3.5" width="7" height="7" rx="1.8" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="1.8" />
      <rect x="13.5" y="13.5" width="7" height="7" rx="1.8" />
    </>
  ),
  inbox: (
    <>
      <path d="M4 13.2 6.3 6a2 2 0 0 1 1.9-1.4h7.6A2 2 0 0 1 17.7 6L20 13.2V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-4.8Z" />
      <path d="M4 13.2h4.1l1.3 2.2h5.2l1.3-2.2H20" />
    </>
  ),
  sliders: (
    <>
      <path d="M4 6h3M11 6h9M4 12h9M17 12h3M4 18h1M9 18h11" />
      <circle cx="9" cy="6" r="2" />
      <circle cx="15" cy="12" r="2" />
      <circle cx="7" cy="18" r="2" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="6.8" />
      <path d="m16.2 16.2 4.3 4.3" />
    </>
  ),
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  chevronDown: <path d="m6 9 6 6 6-6" />,
  chevronUp: <path d="m6 15 6-6 6 6" />,
  chevronRight: <path d="m9 6 6 6-6 6" />,
  chevronLeft: <path d="m15 6-6 6 6 6" />,
  panelCollapse: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2.5" />
      <path d="M9 4v16M16.2 9.5 13.7 12l2.5 2.5" />
    </>
  ),
  panelExpand: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2.5" />
      <path d="M9 4v16M13.8 9.5 16.3 12l-2.5 2.5" />
    </>
  ),
  external: (
    <>
      <path d="M14 4h6v6M20 4l-9 9" />
      <path d="M10 6H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4" />
    </>
  ),
  logout: (
    <>
      <path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4" />
      <path d="m15 8 4 4-4 4M19 12H9" />
    </>
  ),
  refresh: (
    <>
      <path d="M20 11.5a8 8 0 1 0-2.4 5.7" />
      <path d="M20 5.5v6h-6" />
    </>
  ),
  arrowUpRight: <path d="M7 17 17 7M9 7h8v8" />,
  arrowDownRight: <path d="M7 7l10 10M17 9v8H9" />,
  arrowRight: <path d="M4 12h16M14 6l6 6-6 6" />,
  arrowLeft: <path d="M20 12H4M10 6l-6 6 6 6" />,
  arrowUp: <path d="M12 19V5M6 11l6-6 6 6" />,
  arrowDown: <path d="M12 5v14M6 13l6 6 6-6" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  alert: (
    <>
      <path d="M12 4.2 3.1 19.4h17.8L12 4.2Z" />
      <path d="M12 10v4.4" />
      <circle cx="12" cy="16.9" r=".7" fill="currentColor" stroke="none" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="8.6" />
      <path d="M12 11v5.2" />
      <circle cx="12" cy="7.9" r=".7" fill="currentColor" stroke="none" />
    </>
  ),
  chart: (
    <>
      <path d="M4 20h16" />
      <rect x="6" y="11" width="3" height="6" rx="1" />
      <rect x="11" y="7" width="3" height="10" rx="1" />
      <rect x="16" y="4" width="3" height="13" rx="1" />
    </>
  ),
  donut: (
    <>
      <path d="M12 3.2a8.8 8.8 0 1 0 8.8 8.8H12V3.2Z" />
      <path d="M14.8 3.7A8.8 8.8 0 0 1 20.3 9.2h-5.5V3.7Z" />
    </>
  ),
  layers: (
    <>
      <path d="m12 4 8 4-8 4-8-4 8-4Z" />
      <path d="m4 12 8 4 8-4M4 16l8 4 8-4" />
    </>
  ),
  download: <path d="M12 4v10.5M8 10.8l4 4 4-4M5 19.5h14" />,
  clip: (
    <path d="m20 11.5-7.7 7.7a4.2 4.2 0 0 1-6-6l8.1-8.1a2.8 2.8 0 0 1 4 4l-8.1 8.1a1.4 1.4 0 0 1-2-2l7.3-7.3" />
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.4V12l3.1 2" />
    </>
  ),
  mail: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2.2" />
      <path d="m4.2 7.2 7.8 5.8 7.8-5.8" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8" r="3.8" />
      <path d="M4.8 20a7.4 7.4 0 0 1 14.4 0" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="8.8" />
      <path d="M3.2 12h17.6M12 3.2c2.5 2.5 3.8 5.5 3.8 8.8s-1.3 6.3-3.8 8.8c-2.5-2.5-3.8-5.5-3.8-8.8s1.3-6.3 3.8-8.8Z" />
    </>
  ),
  filter: <path d="M4 6h16l-6.2 7.1V18l-3.6 1.8v-6.7L4 6Z" />,
  calendar: (
    <>
      <rect x="3.5" y="5" width="17" height="15" rx="2.2" />
      <path d="M3.5 10h17M8 3.2V6M16 3.2V6" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="10.5" width="14" height="9.5" rx="2.2" />
      <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
    </>
  ),
  eye: (
    <>
      <path d="M2.5 12S6 5.6 12 5.6 21.5 12 21.5 12 18 18.4 12 18.4 2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="2.9" />
    </>
  ),
  building: (
    <>
      <path d="M4 20.5h16M5.5 20.5V5.2a1 1 0 0 1 1-1h7a1 1 0 0 1 1 1v15.3M14.5 9.5h3a1 1 0 0 1 1 1v10" />
      <path d="M8.2 8h1.6M8.2 11.2h1.6M8.2 14.4h1.6M11 8h.1M11 11.2h.1M11 14.4h.1" />
    </>
  ),
  spark: <path d="M12 3.5 13.9 9l5.6 1.9-5.6 1.9L12 18.4l-1.9-5.6L4.5 10.9 10.1 9 12 3.5Z" />,
}

export default function Icon({ name, size = 18, strokeWidth = 1.7, className = '' }) {
  return (
    <svg
      className={`adm-icon${className ? ` ${className}` : ''}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name] ?? PATHS.info}
    </svg>
  )
}
