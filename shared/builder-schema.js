// Shared Project Builder schema and business rules.
// Imported by both the browser app and the Node backend so validation,
// option lists and limits stay consistent.

export const PROJECT_TYPES = [
  {
    key: 'residential',
    label: 'Residential',
    description: 'Homes, apartments and private interiors — kitchens, wardrobes and custom-made pieces.',
  },
  {
    key: 'commercial',
    label: 'Commercial',
    description: 'Offices, retail and hospitality spaces — joinery, furniture and fit-outs.',
  },
]

export const SERVICE_DEFINITIONS = [
  {
    key: 'kitchens',
    label: 'Kitchens',
    description: 'Custom-made cabinetry, worktops and layouts planned around your space.',
  },
  {
    key: 'wardrobes',
    label: 'Wardrobes',
    description: 'Fitted sliding, hinged or walk-in storage made to measure.',
  },
  {
    key: 'cnc',
    label: 'CNC Services',
    description: 'Precision cutting, engraving and decorative panel work.',
  },
  {
    key: 'furniture',
    label: 'Furniture',
    description: 'One-off and fitted pieces for residential and commercial spaces.',
  },
  {
    key: 'fitouts',
    label: 'Interior Fit-outs',
    description: 'Coordinated interior works — from reception to workspaces.',
  },
]

export const SERVICE_KEYS = SERVICE_DEFINITIONS.map((service) => service.key)
export const SERVICE_LABELS = Object.fromEntries(
  SERVICE_DEFINITIONS.map((service) => [service.key, service.label]),
)

export const KITCHEN_LAYOUTS = [
  { key: 'straight', label: 'Straight kitchen', note: 'Single run of cabinets along one wall.' },
  { key: 'lShape', label: 'L-shaped kitchen', note: 'Two runs meeting at a right angle.' },
  { key: 'uShape', label: 'U-shaped kitchen', note: 'Three runs wrapping three sides.' },
  { key: 'island', label: 'Kitchen with island', note: 'A separate central island.' },
  { key: 'notSure', label: 'Other / Not sure', note: 'We can review the layout together.' },
]

export const KITCHEN_MEASUREMENT_MODES = [
  { key: 'simple', label: 'Simple measurements', note: 'Total cabinet length and worktop area.' },
  { key: 'advanced', label: 'Advanced measurements', note: 'Separate base, wall and tall cabinet runs.' },
  { key: 'measure', label: 'I need Renocon to measure', note: 'Continue without dimensions — we will assess on site.' },
]

export const MATERIAL_OPTIONS = [
  { key: 'melamine', label: 'Melamine', note: 'Hard-wearing, versatile laminate finish.' },
  { key: 'paintedMdf', label: 'Painted MDF', note: 'Smooth painted finish in your chosen colour.' },
  { key: 'woodVeneer', label: 'Wood veneer', note: 'Natural timber grain and warmth.' },
  { key: 'texturedPvc', label: 'Textured / PVC finish', note: 'Textured, moisture-resistant surface.' },
]

export const WORKTOP_OPTIONS = [
  { key: 'granite', label: 'Granite', note: 'Natural stone, durable and hard-wearing.' },
  { key: 'quartz', label: 'Quartz', note: 'Engineered stone with a consistent surface.' },
  { key: 'other', label: 'Other / Not sure', note: 'We will confirm available options with you.' },
]

export const KITCHEN_ADDITIONS = [
  { key: 'drawers', label: 'Drawers' },
  { key: 'extraStorage', label: 'Additional storage' },
  { key: 'tallCabinets', label: 'Tall cabinets' },
  { key: 'specialStorage', label: 'Special storage requirements' },
  { key: 'other', label: 'Other custom requirements' },
]

export const WARDROBE_TYPES = [
  { key: 'sliding', label: 'Sliding-door wardrobe', note: 'Smooth sliding door fronts.' },
  { key: 'hinged', label: 'Hinged-door wardrobe', note: 'Traditional side-hung doors.' },
  { key: 'walkIn', label: 'Walk-in wardrobe', note: 'Open storage within a dedicated space.' },
  { key: 'notSure', label: 'Other / Not sure', note: 'We can advise on the best type.' },
]

export const WARDROBE_MEASUREMENT_MODES = [
  { key: 'simple', label: 'Simple measurements', note: 'Overall width, height and depth.' },
  { key: 'advanced', label: 'Advanced measurements', note: 'Individual sections and their dimensions.' },
  { key: 'measure', label: 'I need Renocon to measure', note: 'Continue without dimensions — we will assess on site.' },
]

export const WARDROBE_OPTIONS = [
  { key: 'internalDrawers', label: 'Internal drawers' },
  { key: 'hangingSections', label: 'Hanging sections' },
  { key: 'shelving', label: 'Shelving' },
  { key: 'otherStorage', label: 'Other storage requirements' },
]

export const CNC_MATERIALS = [
  { key: 'mdf', label: 'MDF', note: 'Smooth, paint-ready engineered board.' },
  { key: 'acp', label: 'ACP', note: 'Aluminium composite panel.' },
  { key: 'pvcFoam', label: 'PVC foam board', note: 'Lightweight, moisture-resistant board.' },
  { key: 'other', label: 'Other / Not sure', note: 'We will confirm the material with you.' },
]

export const CNC_WORK_TYPES = [
  { key: 'cutting', label: 'Cutting' },
  { key: 'engraving', label: 'Engraving' },
  { key: 'decorativePatterns', label: 'Decorative patterns' },
  { key: 'other', label: 'Other custom work' },
]

export const FURNITURE_CATEGORIES = [
  {
    key: 'officeDesk',
    label: 'Office desk',
    note: 'Work desk sized for home or office use.',
    photo: 'open-plan-office',
    dims: [
      { key: 'lengthCm', label: 'Length', placeholder: '160' },
      { key: 'depthCm', label: 'Depth', placeholder: '70' },
      { key: 'heightCm', label: 'Height', placeholder: '75' },
    ],
  },
  {
    key: 'tvUnit',
    label: 'TV unit',
    note: 'Low media console with storage.',
    photo: 'joinery-alcove',
    dims: [
      { key: 'widthCm', label: 'Width', placeholder: '180' },
      { key: 'depthCm', label: 'Depth', placeholder: '45' },
      { key: 'heightCm', label: 'Height', placeholder: '55' },
    ],
  },
  {
    key: 'diningTable6',
    label: 'Dining table, 6-seater',
    note: 'Dining table sized for six people.',
    photo: 'kitchen-artwork',
    dims: [
      { key: 'lengthCm', label: 'Length', placeholder: '180' },
      { key: 'widthCm', label: 'Width', placeholder: '90' },
      { key: 'heightCm', label: 'Height', placeholder: '75' },
    ],
  },
  {
    key: 'customBedFrame',
    label: 'Custom bed frame',
    note: 'Made-to-fit bed frame and headboard.',
    photo: 'childrens-room',
    dims: [
      { key: 'widthCm', label: 'Width', placeholder: '180' },
      { key: 'lengthCm', label: 'Length', placeholder: '200' },
      { key: 'heightCm', label: 'Height', placeholder: '45' },
    ],
  },
  {
    key: 'sofaSet',
    label: 'Sofa set',
    note: 'Custom seating arrangement.',
    photo: 'open-plan-workspace',
    dims: [
      { key: 'widthCm', label: 'Overall width', placeholder: '240' },
      { key: 'depthCm', label: 'Depth', placeholder: '90' },
      { key: 'heightCm', label: 'Height', placeholder: '80' },
      { key: 'seats', label: 'Number of seats', placeholder: '3' },
    ],
  },
  {
    key: 'storageUnit',
    label: 'Storage unit',
    note: 'Shelving, cabinets or fitted storage.',
    photo: 'fitted-wardrobe',
    dims: [
      { key: 'widthCm', label: 'Width', placeholder: '120' },
      { key: 'heightCm', label: 'Height', placeholder: '200' },
      { key: 'depthCm', label: 'Depth', placeholder: '45' },
    ],
  },
  {
    key: 'otherCustom',
    label: 'Other custom furniture',
    note: 'A one-off piece made to your brief.',
    photo: 'reception-desk',
    dims: [],
  },
]

export const FURNITURE_CATEGORY_KEYS = FURNITURE_CATEGORIES.map((category) => category.key)

export const FURNITURE_MATERIALS = [
  { key: 'melamine', label: 'Melamine' },
  { key: 'paintedMdf', label: 'Painted MDF' },
  { key: 'woodVeneer', label: 'Wood veneer' },
  { key: 'texturedPvc', label: 'Textured / PVC finish' },
  { key: 'notSure', label: 'Not sure yet' },
]

export const FURNITURE_DESIGN_PREFERENCES = [
  { key: 'contemporary', label: 'Contemporary' },
  { key: 'minimal', label: 'Minimal' },
  { key: 'classic', label: 'Classic' },
  { key: 'notSure', label: 'Not sure yet' },
]

export const FITOUT_PROPERTY_TYPES = [
  { key: 'office', label: 'Office', commercial: true },
  { key: 'retailCommercial', label: 'Retail / Commercial', commercial: true },
  { key: 'residential', label: 'Residential', commercial: false },
  { key: 'other', label: 'Other', commercial: false },
]

export const FITOUT_AREAS = [
  { key: 'reception', label: 'Reception' },
  { key: 'workspaces', label: 'Workspaces' },
  { key: 'meetingRooms', label: 'Meeting rooms' },
  { key: 'kitchens', label: 'Kitchens' },
  { key: 'storage', label: 'Storage' },
  { key: 'generalInterior', label: 'General interior works' },
  { key: 'other', label: 'Other' },
]

export const FITOUT_FINISH_LEVELS = [
  {
    key: 'essential',
    label: 'Essential',
    note: 'Clean, practical finishes and standard fittings.',
    photo: 'open-plan-workspace',
  },
  {
    key: 'standard',
    label: 'Standard',
    note: 'Refined materials, considered joinery and fittings.',
    photo: 'office-stairs',
  },
  {
    key: 'premium',
    label: 'Premium',
    note: 'Custom detailing and elevated finishes throughout.',
    photo: 'lounge-timber-panelling',
  },
]

export const QUOTATION_STATUSES = [
  'New',
  'Under Review',
  'Awaiting More Information',
  'Quotation Prepared',
  'Sent to Customer',
  'Accepted',
  'Declined',
  'Closed',
]

export const BUDGET_RANGES = [
  'Not sure yet',
  'Under KES 200,000',
  'KES 200,000 – 500,000',
  'KES 500,000 – 1,000,000',
  'KES 1,000,000 – 2,500,000',
  'Over KES 2,500,000',
  'Prefer not to say',
]

export const LIMITS = {
  maxFiles: 8,
  maxFileSizeMb: 10,
  maxTextShort: 120,
  maxTextMedium: 200,
  maxTextLong: 2000,
  maxLinearMetres: 50,
  maxWorktopSqm: 500,
  maxDrawerUnits: 100,
  maxWardrobeWidthM: 20,
  maxWardrobeHeightM: 6,
  maxWardrobeDepthM: 3,
  maxSections: 12,
  maxCncSheets: 500,
  maxFurnitureQty: 100,
  maxFurnitureCm: 5000,
  maxFurnitureSeats: 30,
  maxFitoutSqm: 100000,
  maxFitoutRooms: 500,
}

export function getServiceDefinition(key) {
  return SERVICE_DEFINITIONS.find((service) => service.key === key) ?? null
}

export function getFurnitureCategory(key) {
  return FURNITURE_CATEGORIES.find((category) => category.key === key) ?? null
}

export function labelFor(list, key) {
  return list.find((item) => item.key === key)?.label ?? ''
}

export function createEmptyConfigs() {
  return {
    kitchens: {
      layout: '',
      measurementMode: '',
      simple: { cabinetLength: '', worktopArea: '' },
      advanced: {
        baseLength: '',
        wallLength: '',
        tallLength: '',
        worktopArea: '',
        drawerUnits: '',
      },
      cabinetMaterial: '',
      worktopMaterial: '',
      additions: [],
      notes: '',
    },
    wardrobes: {
      type: '',
      measurementMode: '',
      simple: { width: '', height: '', depth: '' },
      advanced: { sections: [{ width: '', height: '' }], depth: '' },
      material: '',
      mirrorDoors: false,
      options: [],
      notes: '',
    },
    cnc: {
      material: '',
      workRequired: [],
      sheetQuantity: '',
      thickness: '',
      dimensions: '',
      engravingRequirement: '',
      complex3d: false,
      additionalInstructions: '',
    },
    furniture: {
      category: '',
      quantity: '1',
      needsMeasure: false,
      dimensions: {},
      materialPreference: '',
      colourFinish: '',
      designPreference: '',
      specialRequirements: '',
    },
    fitouts: {
      propertyType: '',
      areas: [],
      needsMeasure: false,
      floorAreaSqm: '',
      rooms: '',
      drawingsAvailable: 'unknown',
      finishLevel: '',
      notes: '',
    },
  }
}

export function createInitialBuilderState() {
  return {
    projectType: '',
    services: [],
    configs: createEmptyConfigs(),
    details: {
      location: '',
      address: '',
      budget: '',
      notes: '',
    },
    customer: {
      name: '',
      email: '',
      phone: '',
      company: '',
    },
    attachments: [],
  }
}
