// Project Builder presentation metadata. Real Renocon photography only —
// see src/data/images.js for the manifest of available slugs. Material
// "swatches" are CSS colour/finish chips, never fabricated project photos.

export const PROJECT_TYPE_MEDIA = {
  residential: {
    photo: 'kitchen-peninsula',
    alt: 'Custom-made kitchen with a peninsula and warm timber joinery in a private home',
    caption: 'Residential interiors',
  },
  commercial: {
    photo: 'open-plan-office',
    alt: 'Open-plan office interior with desks and glazed partitions',
    caption: 'Commercial interiors',
  },
}

export const SERVICE_MEDIA = {
  kitchens: {
    photo: 'handleless-kitchen',
    alt: 'Handleless kitchen with pale cabinetry and a stone worktop',
    caption: 'Custom-made kitchens',
  },
  wardrobes: {
    photo: 'fitted-wardrobe',
    alt: 'Fitted wardrobe with full-height doors and warm timber interior',
    caption: 'Fitted wardrobes',
  },
  cnc: {
    photo: 'sculpted-wall-panels',
    alt: 'Sculpted decorative wall panels produced with precision CNC routing',
    caption: 'CNC services',
  },
  furniture: {
    photo: 'joinery-alcove',
    alt: 'Custom-made joinery alcove with shelving and a built-in seat',
    caption: 'Custom-made furniture',
  },
  fitouts: {
    photo: 'lounge-timber-panelling',
    alt: 'Completed interior fit-out with timber wall panelling and lounge seating',
    caption: 'Interior fit-outs',
  },
}

export const DEFAULT_PREVIEW = {
  photo: 'lounge-timber-panelling',
  alt: 'Completed Renocon interior with timber wall panelling and lounge seating',
  caption: 'Renocon interiors',
}

export const MATERIAL_SWATCHES = {
  melamine: { swatch: 'swatch--melamine', label: 'Warm ivory melamine' },
  paintedMdf: { swatch: 'swatch--painted-mdf', label: 'Deep charcoal painted MDF' },
  woodVeneer: { swatch: 'swatch--wood-veneer', label: 'Natural wood veneer' },
  texturedPvc: { swatch: 'swatch--textured-pvc', label: 'Textured stone-grey PVC' },
  notSure: { swatch: 'swatch--unsure', label: 'Selection to be confirmed' },
}

export const WORKTOP_SWATCHES = {
  granite: { swatch: 'swatch--granite', label: 'Speckled granite' },
  quartz: { swatch: 'swatch--quartz', label: 'Pale engineered quartz' },
  other: { swatch: 'swatch--unsure', label: 'Worktop to be confirmed' },
}

export const WARDROBE_MATERIAL_SWATCHES = {
  melamine: MATERIAL_SWATCHES.melamine,
  paintedMdf: MATERIAL_SWATCHES.paintedMdf,
  texturedPvc: MATERIAL_SWATCHES.texturedPvc,
  woodVeneer: MATERIAL_SWATCHES.woodVeneer,
}

export const UPLOAD_ACCEPT = 'image/jpeg,image/png,image/webp,application/pdf,.jpg,.jpeg,.png,.webp,.pdf'

export const ALLOWED_UPLOAD_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf']

export function previewFor({ step, projectType, services, activeService }) {
  if (step === 1) return PROJECT_TYPE_MEDIA[projectType] ?? DEFAULT_PREVIEW
  if (step === 3 && activeService && SERVICE_MEDIA[activeService]) return SERVICE_MEDIA[activeService]
  const first = services.find((key) => SERVICE_MEDIA[key])
  if (first) return SERVICE_MEDIA[first]
  if (projectType && PROJECT_TYPE_MEDIA[projectType]) return PROJECT_TYPE_MEDIA[projectType]
  return DEFAULT_PREVIEW
}

export function formatFileSize(bytes) {
  const value = Number(bytes) || 0
  if (value < 1024) return `${value} B`
  if (value < 1024 * 1024) return `${Math.round(value / 1024)} KB`
  return `${(value / (1024 * 1024)).toFixed(1)} MB`
}
