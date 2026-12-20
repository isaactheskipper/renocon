// Services overview page content.
// Every photograph maps to an authentic Renocon asset in
// scripts/image-manifest.json (see docs/CREDITS.md). Descriptions are literal
// and grounded in the verified service information; no project names, clients,
// locations, awards, dates or specifications are invented.

export const servicesIntro = {
  eyebrow: 'Services',
  lede: 'Renocon brings together bespoke interiors, furniture, specialist joinery and interior fit-outs — considered spaces, made to fit the way you live and work.',
  areas: ['Bespoke interiors', 'Furniture', 'Specialist joinery', 'Interior fit-outs'],
  jump: 'Explore the services',
  hero: {
    slug: 'kitchen-peninsula',
    alt: 'Kitchen peninsula with a pale stone worktop, timber open shelving, a woven pendant light and dark cabinetry',
    caption: 'Kitchen peninsula — stone, timber & light',
    sizes: '(max-width: 640px) 92vw, (max-width: 1040px) 94vw, (min-width: 1700px) 700px, 47vw',
  },
}

export const directory = [
  {
    n: '01',
    name: 'Kitchens',
    href: '#kitchens',
    copy: 'Bespoke kitchen design, cabinetry and installation — planned around the room and the way you cook.',
  },
  {
    n: '02',
    name: 'Wardrobes',
    href: '#wardrobes',
    copy: 'Fitted wardrobes and custom storage, with shelves, rails and interior fittings made to measure.',
  },
  {
    n: '03',
    name: 'CNC Services',
    href: '#cnc-services',
    copy: 'Precision cutting, shaping and detailing for bespoke joinery and sculpted panel work.',
  },
  {
    n: '04',
    name: 'Furniture',
    href: '#furniture',
    copy: 'Custom furniture for residential and commercial spaces — one-off pieces and fitted joinery.',
  },
  {
    n: '05',
    name: 'Interior Fit-outs',
    href: '#interior-fit-outs',
    copy: 'Complete interior fit-outs that bring joinery, finishes and furniture together in one coordinated job.',
  },
]

export const kitchens = {
  n: '01',
  name: 'Kitchens',
  meta: 'Design · Cabinetry · Worktops · Installation',
  titleEm: 'made for living.',
  copy: 'Bespoke kitchen design, cabinetry and installation, considered around the room, the way you cook and the things you reach for every day.',
  tags: ['Design', 'Cabinetry', 'Worktops', 'Finishes'],
  cta: 'Start a kitchen conversation',
  main: {
    slug: 'kitchen-artwork',
    alt: 'White kitchen with a large island, warm grey cabinetry, white bar stools and a big colourful abstract artwork',
    caption: 'White kitchen with artwork',
    sizes: '(max-width: 640px) 92vw, (max-width: 1040px) 86vw, (min-width: 1700px) 1000px, 70vw',
  },
  secondary: {
    slug: 'kitchen-window-counter',
    alt: 'Pale stone kitchen worktop beside a wide window, with timber open shelving and dark lower cabinetry',
    caption: 'Window counter & timber shelving',
    sizes: '(max-width: 640px) 82vw, (max-width: 1040px) 38vw, (min-width: 1700px) 440px, 32vw',
  },
  details: [
    {
      slug: 'steel-island-hob',
      alt: 'Dark metallic kitchen island with a gas hob set into a pale polished worktop, lit by low sunlight',
      caption: 'Island & hob detail',
      sizes: '(max-width: 640px) 44vw, (max-width: 1040px) 26vw, 300px',
    },
    {
      slug: 'handleless-kitchen',
      alt: 'Warm beige handleless kitchen cabinets with twin built-in ovens and soft cove lighting',
      caption: 'Handleless cabinetry',
      sizes: '(max-width: 640px) 44vw, (max-width: 1040px) 26vw, 300px',
    },
  ],
}

export const wardrobes = {
  n: '02',
  name: 'Wardrobes',
  meta: 'Fitted storage · Made to measure',
  titleEm: 'a place for everything.',
  copy: 'Fitted wardrobes and storage planned around your space — with shelves, hanging rails, shoe racks and interior fittings made to measure.',
  fittings: ['Shelving', 'Hanging rails', 'Shoe racks', 'Made-to-measure interiors'],
  cta: 'Talk to us about storage',
  main: {
    slug: 'fitted-wardrobe',
    alt: 'Fitted wardrobe interior with oak shelving, hanging rails, shoe racks, folded linen and clothes',
    caption: 'Fitted wardrobe — shelving, rails & shoe racks',
    sizes: '(max-width: 640px) 92vw, (max-width: 1040px) 78vw, (min-width: 1700px) 900px, 62vw',
  },
  detail: {
    slug: 'fitted-wardrobe',
    alt: 'Detail of fitted wardrobe shelving with folded linen, storage boxes and chrome shoe racks',
    caption: 'Shelving & shoe-rack detail',
    sizes: '(max-width: 640px) 52vw, (max-width: 1040px) 24vw, 320px',
  },
}

export const cnc = {
  n: '03',
  name: 'CNC Services',
  meta: 'Precision cutting · Shaping · Detailing',
  titleEm: 'Precision, shaped into detail.',
  copy: 'CNC-cut and sculpted panel work that brings detailed, repeatable designs to life — precision cutting, shaping and detailing for bespoke applications.',
  cta: 'Discuss a CNC project',
  figureLabel: 'Fig. 01 — Sculpted panel relief',
  main: {
    slug: 'sculpted-wall-panels',
    alt: 'Cream sculpted wall panels with a repeating recessed relief pattern meeting at a corner',
    caption: 'Sculpted wall panels — repeating relief across a corner',
    sizes: '(max-width: 640px) 92vw, (max-width: 1700px) 86vw, 1320px',
  },
  detail: {
    slug: 'sculpted-wall-panels',
    alt: 'Close detail of the sculpted cream panel relief showing the depth of each recessed repeat',
    caption: 'Relief detail',
    sizes: '(max-width: 640px) 34vw, 300px',
  },
  steps: [
    {
      n: '01',
      title: 'Precision cutting',
      copy: 'Panels and components are cut cleanly to the drawn design.',
    },
    {
      n: '02',
      title: 'Shaped detailing',
      copy: 'Repeating reliefs and sculpted surfaces are shaped with consistency.',
    },
    {
      n: '03',
      title: 'Bespoke applications',
      copy: 'Cut to suit a specific wall, interior or joinery piece.',
    },
  ],
}

export const furniture = {
  n: '04',
  name: 'Furniture',
  meta: 'Residential & commercial · One-off & fitted',
  titleEm: 'made for the space it lives in.',
  copy: 'Custom furniture for residential and commercial environments — from one-off pieces and built-in seating to reception desks, workstations and fitted storage.',
  cta: 'Start a furniture conversation',
  pieces: [
    {
      n: '01',
      title: 'Reception desks & wall joinery',
      slug: 'reception-desk',
      alt: 'Reception desk in pale stone and timber in front of dark timber wall panelling, framed artwork and pendant lights',
      caption: 'Reception desk & timber wall joinery',
      sizes: '(max-width: 640px) 92vw, (max-width: 1040px) 84vw, (min-width: 1700px) 800px, 56vw',
    },
    {
      n: '02',
      title: 'Built-in seating & alcoves',
      slug: 'joinery-alcove',
      alt: 'Built-in timber alcove with banquette seating, open white shelving, a small table and red chairs',
      caption: 'Built-in alcove seating & shelving',
      sizes: '(max-width: 640px) 92vw, (max-width: 1040px) 72vw, (min-width: 1700px) 680px, 48vw',
    },
    {
      n: '03',
      title: 'Workstations & office furniture',
      slug: 'open-plan-office',
      alt: 'Open-plan office with exposed timber ceiling, brick walls and rows of desks and task chairs',
      caption: 'Workstations & office furniture',
      sizes: '(max-width: 640px) 92vw, (max-width: 1040px) 78vw, (min-width: 1700px) 780px, 54vw',
    },
  ],
}

export const fitOuts = {
  n: '05',
  name: 'Interior Fit-outs',
  meta: 'Complete interior solutions · One coordinated job',
  kicker: 'Joinery, finishes and furniture — brought together.',
  copy: 'Complete interior fit-outs that bring joinery, finishes and furniture together in one coordinated job — interior solutions that bring furniture, finishes and spaces together.',
  cta: 'Plan a fit-out with us',
  main: {
    slug: 'office-stairs',
    alt: 'Bright open-plan office interior with an open steel staircase, glazed meeting area, white table and chairs',
    caption: 'Steel staircase & glazed workspace',
    sizes: '(max-width: 640px) 92vw, (max-width: 1040px) 86vw, (min-width: 1700px) 960px, 66vw',
  },
  secondary: {
    slug: 'open-plan-workspace',
    alt: 'Open-plan workspace with polished concrete floor, a colourful mural wall and soft breakout seating',
    caption: 'Open-plan workspace with mural wall & breakout seating',
    sizes: '(max-width: 640px) 92vw, (max-width: 1040px) 64vw, (min-width: 1700px) 680px, 48vw',
  },
  steps: [
    {
      n: '01',
      title: 'Joinery',
      copy: 'Bespoke joinery and fitted elements made for the space.',
    },
    {
      n: '02',
      title: 'Finishes',
      copy: 'Surfaces and details that bring the interior together.',
    },
    {
      n: '03',
      title: 'Furniture',
      copy: 'Furniture and fitted pieces that complete the room.',
    },
  ],
}
