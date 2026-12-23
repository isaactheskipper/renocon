// Internal paths are derived from Vite's base: './' for portable local builds
// and '/renocon/' for the GitHub Pages deployment, so links resolve correctly
// both at the domain root and under the repository sub-path.
const BASE = import.meta.env.BASE_URL

export const HOME_PATH = BASE
export const ABOUT_PATH = `${BASE}about`
export const SERVICES_PATH = `${BASE}services`
export const PROJECTS_PATH = `${BASE}projects`
export const CONTACT_PATH = `${BASE}contact`
export const BUILDER_PATH = `${BASE}builder`
export const ADMIN_PATH = `${BASE}admin`
export const QUOTE_PATH = `${BASE}quote`
export const quoteRefPath = (reference) => `${QUOTE_PATH}?ref=${encodeURIComponent(reference)}`

// Navigation is shared by the homepage, About, Services, Projects and Contact
// pages. `id` names the destination; `navigationFor(page)` resolves the correct
// href for the page being rendered so every link lands somewhere real.
export const navigation = [
  { id: 'about', label: 'About' },
  { id: 'services', label: 'Services' },
  { id: 'projects', label: 'Projects' },
  { id: 'contact', label: 'Contact' },
  { id: 'builder', label: 'Project Builder' },
]

// About (`/about`), Services (`/services`), Projects (`/projects`) and Contact
// (`/contact`) are dedicated pages. The shared enquiry footer keeps its
// `id="contact"` for compatibility, but navigation now opens the Contact page.
export function navigationFor(page = 'home') {
  return navigation.map(({ id, label }) => {
    if (id === 'about') return { id, label, href: ABOUT_PATH }
    if (id === 'services') return { id, label, href: SERVICES_PATH }
    if (id === 'projects') return { id, label, href: PROJECTS_PATH }
    if (id === 'builder') return { id, label, href: BUILDER_PATH }
    return { id, label, href: CONTACT_PATH }
  })
}

// Shared footer service links deep-link into the matching section of the
// Services overview page (or scroll in-page when already there).
export const footerServiceLinks = [
  { label: 'Kitchens', section: 'kitchens' },
  { label: 'Wardrobes', section: 'wardrobes' },
  { label: 'CNC Services', section: 'cnc-services' },
  { label: 'Office Furniture', section: 'furniture' },
  { label: 'Interior Fit-outs', section: 'interior-fit-outs' },
  { label: 'Bespoke Furniture', section: 'furniture' },
]

export function serviceHref(page = 'home', section = '') {
  return page === 'services' ? `#${section}` : `${SERVICES_PATH}#${section}`
}

// Verified public contact details (renocon.biz, checked for this concept).
// WhatsApp is the number linked from the official site's header/footer
// (checked 2026-12-22); it should be confirmed by Renocon as the intended
// enquiries line before any public launch.
export const contact = {
  email: 'info@renocon.biz',
  phones: [
    { display: '+254 20 2667770', href: 'tel:+254202667770' },
    { display: '+254 20 2667771', href: 'tel:+254202667771' },
  ],
  whatsapp: {
    display: '+254 721 848498',
    number: '254721848498',
    href: 'https://wa.me/254721848498',
  },
  addressLines: ['5 Bandari Road, Nairobi South,', 'Nairobi, Kenya'],
  postal: 'P.O. Box 33167 – 00600, Nairobi',
  mapUrl: 'https://maps.google.com/?cid=10284607581527256252',
}

// Six slides built only from real Renocon photos in ~/renocon-assets-pass2.
// Titles are literal descriptions of each photograph; categories are verified
// service names from the public site / asset manifest. No invented names.
export const projects = [
  {
    slug: 'white-kitchen-island',
    title: 'White handleless kitchen',
    category: 'Kitchens',
    sizes: '(max-width: 900px) 92vw, (max-width: 1300px) 56vw, 720px',
    alt: 'White handleless kitchen with a large island, black pendant lamps and stainless steel appliances',
  },
  {
    slug: 'open-plan-workspace',
    title: 'Open-plan workspace',
    category: 'Interior Fit-out',
    sizes: '(max-width: 900px) 92vw, (max-width: 1300px) 56vw, 720px',
    alt: 'Open-plan workspace with polished concrete floor, a colourful mural wall and soft breakout seating',
  },
  {
    slug: 'open-plan-office',
    title: 'Open-plan office',
    category: 'Office Furniture',
    sizes: '(max-width: 900px) 92vw, (max-width: 1300px) 56vw, 720px',
    alt: 'Open-plan office with exposed timber ceiling, brick walls and rows of desks and task chairs',
  },
  {
    slug: 'fitted-wardrobe',
    title: 'Fitted wardrobe',
    category: 'Wardrobes',
    sizes: '(max-width: 900px) 92vw, (max-width: 1300px) 56vw, 720px',
    alt: 'Fitted wardrobe interior with oak shelving, clothes rails, shoe racks and folded linen',
  },
  {
    slug: 'sculpted-wall-panels',
    title: 'Sculpted wall panels',
    category: 'CNC Services',
    sizes: '(max-width: 900px) 92vw, (max-width: 1300px) 56vw, 720px',
    alt: 'Close-up of cream sculpted wall panels with a repeating recessed relief pattern',
  },
  {
    slug: 'reception-desk',
    title: 'Reception desk & joinery',
    category: 'Office Furniture',
    sizes: '(max-width: 900px) 92vw, (max-width: 1300px) 56vw, 720px',
    alt: 'Reception desk with dark timber wall panelling, framed artwork and pendant lighting',
  },
]

// Services verified against the public site and the available photography.
export const services = [
  {
    n: '01',
    slug: 'workspace-kitchen',
    name: 'Kitchens',
    copy: 'Bespoke kitchens planned around the room and the way you cook — cabinetry, worktops and finishes made to fit.',
    sizes: '(max-width: 900px) 92vw, 380px',
    alt: 'Kitchen island with a white worktop, timber-look cabinetry and stools in a shared workspace',
  },
  {
    n: '02',
    slug: 'fitted-wardrobe',
    name: 'Wardrobes',
    copy: 'Fitted wardrobes and storage with shelves, rails and interior fittings made to measure for your space.',
    sizes: '(max-width: 900px) 92vw, 380px',
    alt: 'Inside a fitted wardrobe with oak shelving, hanging rails, shoe racks and folded clothes',
  },
  {
    n: '03',
    slug: 'sculpted-wall-panels',
    name: 'CNC Services',
    copy: 'CNC-cut and sculpted panel work that brings detailed, repeatable designs to life.',
    sizes: '(max-width: 900px) 92vw, 380px',
    alt: 'Sculpted cream wall panels showing the repeating relief cut into each panel',
  },
  {
    n: '04',
    slug: 'open-plan-office',
    name: 'Office Furniture',
    copy: 'Workstations, desks, storage and reception joinery for offices and shared workspaces.',
    sizes: '(max-width: 900px) 92vw, 380px',
    alt: 'Open-plan office with exposed timber ceiling, brick walls and rows of desks and task chairs',
  },
  {
    n: '05',
    slug: 'open-plan-workspace',
    name: 'Interior Fit-outs',
    copy: 'Complete interior fit-outs that bring joinery, finishes and furniture together in one coordinated job.',
    sizes: '(max-width: 900px) 92vw, 380px',
    alt: 'Colourful open-plan interior fit-out with a mural wall and breakout lounge seating',
  },
  {
    n: '06',
    slug: 'childrens-room',
    name: "Children's Furniture & Toys",
    copy: 'Playful, made-to-fit furniture and play pieces for nurseries, playrooms and family spaces.',
    sizes: '(max-width: 900px) 92vw, 380px',
    alt: 'Bright children’s room with wooden furniture, a house bed and a clothes rail',
  },
  {
    n: '07',
    slug: 'joinery-alcove',
    name: 'Bespoke Furniture',
    copy: 'One-off pieces — built-in seating, shelving, reception desks and joinery — made for a specific space.',
    sizes: '(max-width: 900px) 92vw, 380px',
    alt: 'Built-in oak joinery alcove with banquette seating, open shelving and a table',
  },
]
