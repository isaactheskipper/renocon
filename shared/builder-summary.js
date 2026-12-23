// Human-readable summaries of service configurations, shared by the review
// step, admin dashboard and email notifications.

import {
  CNC_MATERIALS,
  CNC_WORK_TYPES,
  FITOUT_AREAS,
  FITOUT_FINISH_LEVELS,
  FITOUT_PROPERTY_TYPES,
  FURNITURE_CATEGORIES,
  FURNITURE_DESIGN_PREFERENCES,
  FURNITURE_MATERIALS,
  KITCHEN_ADDITIONS,
  KITCHEN_LAYOUTS,
  KITCHEN_MEASUREMENT_MODES,
  MATERIAL_OPTIONS,
  WARDROBE_MEASUREMENT_MODES,
  WARDROBE_OPTIONS,
  WARDROBE_TYPES,
  WORKTOP_OPTIONS,
  labelFor,
  getFurnitureCategory,
} from './builder-schema.js'

const clean = (value) => String(value ?? '').trim()
const joinLabels = (list, keys) => {
  const values = Array.isArray(keys) ? keys : []
  const labels = values.map((key) => labelFor(list, key) || key).filter(Boolean)
  return labels.length ? labels.join(', ') : ''
}
const yesNo = (value) => (value === true ? 'Yes' : value === false ? 'No' : '')
const measureOrMetres = (value, unit = 'm') =>
  clean(value) === '' ? '' : `${clean(value)} ${unit}`
const dimensions = (value) => (clean(value) === '' ? 'Not provided' : value)
const ensure = (rows) => rows.filter((row) => row.value !== '' && row.value !== undefined && row.value !== null)

export function describeService(serviceKey, config) {
  const cfg = config ?? {}

  if (serviceKey === 'kitchens') {
    const modeLabel = labelFor(KITCHEN_MEASUREMENT_MODES, cfg.measurementMode)
    const rows = [
      { label: 'Layout', value: labelFor(KITCHEN_LAYOUTS, cfg.layout) || 'Not selected' },
      { label: 'Measurements', value: modeLabel || 'Not selected' },
    ]
    if (cfg.measurementMode === 'simple') {
      rows.push(
        { label: 'Total cabinet length', value: measureOrMetres(cfg.simple?.cabinetLength, 'lm') },
        { label: 'Worktop area', value: measureOrMetres(cfg.simple?.worktopArea, 'm²') },
      )
    } else if (cfg.measurementMode === 'advanced') {
      rows.push(
        { label: 'Base cabinets', value: measureOrMetres(cfg.advanced?.baseLength, 'lm') },
        { label: 'Wall cabinets', value: measureOrMetres(cfg.advanced?.wallLength, 'lm') },
        { label: 'Tall cabinets', value: measureOrMetres(cfg.advanced?.tallLength, 'lm') },
        { label: 'Worktop area', value: measureOrMetres(cfg.advanced?.worktopArea, 'm²') },
        { label: 'Standard drawer units', value: clean(cfg.advanced?.drawerUnits) },
      )
    } else if (cfg.measurementMode === 'measure') {
      rows.push({ label: 'Site measure', value: 'Renocon to measure' })
    }
    rows.push(
      { label: 'Cabinet material', value: labelFor(MATERIAL_OPTIONS, cfg.cabinetMaterial) || 'Not selected' },
      { label: 'Worktop', value: labelFor(WORKTOP_OPTIONS, cfg.worktopMaterial) || 'Not selected' },
      { label: 'Additional requirements', value: joinLabels(KITCHEN_ADDITIONS, cfg.additions) },
      { label: 'Notes', value: clean(cfg.notes) },
    )
    return ensure(rows)
  }

  if (serviceKey === 'wardrobes') {
    const rows = [
      { label: 'Wardrobe type', value: labelFor(WARDROBE_TYPES, cfg.type) || 'Not selected' },
      { label: 'Measurements', value: labelFor(WARDROBE_MEASUREMENT_MODES, cfg.measurementMode) || 'Not selected' },
    ]
    if (cfg.measurementMode === 'simple') {
      rows.push(
        { label: 'Width', value: measureOrMetres(cfg.simple?.width) },
        { label: 'Height', value: measureOrMetres(cfg.simple?.height) },
        { label: 'Depth', value: measureOrMetres(cfg.simple?.depth) },
      )
    } else if (cfg.measurementMode === 'advanced') {
      const sections = Array.isArray(cfg.advanced?.sections) ? cfg.advanced.sections : []
      rows.push(
        { label: 'Sections', value: sections.length ? String(sections.length) : '' },
        {
          label: 'Section dimensions',
          value: sections
            .map((section, index) => {
              const w = clean(section?.width)
              const h = clean(section?.height)
              if (!w && !h) return ''
              return `Section ${index + 1}: ${w || '—'} m × ${h || '—'} m`
            })
            .filter(Boolean)
            .join('; '),
        },
        { label: 'Depth', value: measureOrMetres(cfg.advanced?.depth) },
      )
    } else if (cfg.measurementMode === 'measure') {
      rows.push({ label: 'Site measure', value: 'Renocon to measure' })
    }
    rows.push(
      { label: 'Material & finish', value: labelFor(MATERIAL_OPTIONS, cfg.material) || 'Not selected' },
      { label: 'Mirror doors', value: cfg.mirrorDoors ? 'Yes' : 'No' },
      { label: 'Additional options', value: joinLabels(WARDROBE_OPTIONS, cfg.options) },
      { label: 'Notes', value: clean(cfg.notes) },
    )
    return ensure(rows)
  }

  if (serviceKey === 'cnc') {
    return ensure([
      { label: 'Material', value: labelFor(CNC_MATERIALS, cfg.material) || 'Not selected' },
      { label: 'Work required', value: joinLabels(CNC_WORK_TYPES, cfg.workRequired) || 'Not selected' },
      { label: 'Sheet quantity', value: clean(cfg.sheetQuantity) },
      { label: 'Thickness', value: clean(cfg.thickness) },
      { label: 'Dimensions', value: clean(cfg.dimensions) },
      { label: 'Engraving requirement', value: clean(cfg.engravingRequirement) },
      { label: 'Complex 3D carving', value: cfg.complex3d ? 'Yes — manual quotation required' : '' },
      { label: 'Additional instructions', value: clean(cfg.additionalInstructions) },
    ])
  }

  if (serviceKey === 'furniture') {
    const category = getFurnitureCategory(cfg.category)
    const rows = [
      { label: 'Furniture type', value: category?.label || 'Not selected' },
      { label: 'Quantity', value: clean(cfg.quantity) },
    ]
    if (category && category.dims.length > 0) {
      if (cfg.needsMeasure) {
        rows.push({ label: 'Dimensions', value: 'Renocon to measure' })
      } else {
        const dims = cfg.dimensions ?? {}
        const dimText = category.dims
          .map((dim) => {
            const value = clean(dims[dim.key])
            return value ? `${dim.label}: ${value}${dim.key === 'seats' ? '' : ' cm'}` : ''
          })
          .filter(Boolean)
          .join('; ')
        if (dimText) rows.push({ label: 'Approximate dimensions', value: dimText })
      }
    }
    rows.push(
      { label: 'Material preference', value: labelFor(FURNITURE_MATERIALS, cfg.materialPreference) || 'Not selected' },
      { label: 'Colour or finish', value: clean(cfg.colourFinish) },
      { label: 'Design preference', value: labelFor(FURNITURE_DESIGN_PREFERENCES, cfg.designPreference) || 'Not selected' },
      { label: 'Special requirements', value: clean(cfg.specialRequirements) },
    )
    return ensure(rows)
  }

  if (serviceKey === 'fitouts') {
    return ensure([
      { label: 'Property type', value: labelFor(FITOUT_PROPERTY_TYPES, cfg.propertyType) || 'Not selected' },
      { label: 'Areas involved', value: joinLabels(FITOUT_AREAS, cfg.areas) || 'Not selected' },
      {
        label: 'Approximate floor area',
        value: cfg.needsMeasure ? 'Renocon to measure' : measureOrMetres(cfg.floorAreaSqm, 'm²'),
      },
      { label: 'Rooms or spaces', value: clean(cfg.rooms) },
      {
        label: 'Architectural drawings',
        value: cfg.drawingsAvailable === 'yes' ? 'Available' : cfg.drawingsAvailable === 'no' ? 'Not available' : '',
      },
      { label: 'Finish level', value: labelFor(FITOUT_FINISH_LEVELS, cfg.finishLevel) || 'Not selected' },
      { label: 'Notes', value: clean(cfg.notes) },
    ])
  }

  return []
}

export function describeProjectType(projectType) {
  if (projectType === 'residential') return 'Residential'
  if (projectType === 'commercial') return 'Commercial'
  return 'Not selected'
}

export const __unused = { dimensions, FURNITURE_CATEGORIES }
