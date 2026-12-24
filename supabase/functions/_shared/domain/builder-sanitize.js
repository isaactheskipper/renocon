// Sanitises service configuration payloads to known fields only before they
// are validated, priced, stored or displayed.

import {
  CNC_MATERIALS,
  CNC_WORK_TYPES,
  FITOUT_AREAS,
  FITOUT_FINISH_LEVELS,
  FITOUT_PROPERTY_TYPES,
  FURNITURE_DESIGN_PREFERENCES,
  FURNITURE_MATERIALS,
  KITCHEN_ADDITIONS,
  MATERIAL_OPTIONS,
  WARDROBE_OPTIONS,
  WARDROBE_TYPES,
  WORKTOP_OPTIONS,
  KITCHEN_LAYOUTS,
  KITCHEN_MEASUREMENT_MODES,
  WARDROBE_MEASUREMENT_MODES,
  getFurnitureCategory,
} from './builder-schema.js'

const clean = (value) => String(value ?? '').trim()
const toNumOrNull = (value) => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}
const keyList = (list) => list.map((item) => item.key)
const pickKeys = (list, values) => {
  const allowed = new Set(keyList(list))
  return [...new Set(Array.isArray(values) ? values : [])].filter((value) => allowed.has(value))
}
const enumValue = (list, value) => {
  const str = clean(value)
  return keyList(list).includes(str) ? str : ''
}

export function sanitiseServiceConfig(serviceKey, config) {
  const cfg = config && typeof config === 'object' ? config : {}

  if (serviceKey === 'kitchens') {
    const simple = cfg.simple ?? {}
    const advanced = cfg.advanced ?? {}
    return {
      layout: enumValue(KITCHEN_LAYOUTS, cfg.layout),
      measurementMode: enumValue(KITCHEN_MEASUREMENT_MODES, cfg.measurementMode),
      simple: {
        cabinetLength: toNumOrNull(simple.cabinetLength),
        worktopArea: toNumOrNull(simple.worktopArea),
      },
      advanced: {
        baseLength: toNumOrNull(advanced.baseLength),
        wallLength: toNumOrNull(advanced.wallLength),
        tallLength: toNumOrNull(advanced.tallLength),
        worktopArea: toNumOrNull(advanced.worktopArea),
        drawerUnits: toNumOrNull(advanced.drawerUnits),
      },
      cabinetMaterial: enumValue(MATERIAL_OPTIONS, cfg.cabinetMaterial),
      worktopMaterial: enumValue(WORKTOP_OPTIONS, cfg.worktopMaterial),
      additions: pickKeys(KITCHEN_ADDITIONS, cfg.additions),
      notes: clean(cfg.notes).slice(0, 2000),
    }
  }

  if (serviceKey === 'wardrobes') {
    const simple = cfg.simple ?? {}
    const advanced = cfg.advanced ?? {}
    const sections = Array.isArray(advanced.sections) ? advanced.sections : []
    return {
      type: enumValue(WARDROBE_TYPES, cfg.type),
      measurementMode: enumValue(WARDROBE_MEASUREMENT_MODES, cfg.measurementMode),
      simple: {
        width: toNumOrNull(simple.width),
        height: toNumOrNull(simple.height),
        depth: toNumOrNull(simple.depth),
      },
      advanced: {
        sections: sections.slice(0, 20).map((section) => ({
          width: toNumOrNull(section?.width),
          height: toNumOrNull(section?.height),
        })),
        depth: toNumOrNull(advanced.depth),
      },
      material: enumValue(MATERIAL_OPTIONS, cfg.material),
      mirrorDoors: cfg.mirrorDoors === true,
      options: pickKeys(WARDROBE_OPTIONS, cfg.options),
      notes: clean(cfg.notes).slice(0, 2000),
    }
  }

  if (serviceKey === 'cnc') {
    return {
      material: enumValue(CNC_MATERIALS, cfg.material),
      workRequired: pickKeys(CNC_WORK_TYPES, cfg.workRequired),
      sheetQuantity: toNumOrNull(cfg.sheetQuantity),
      thickness: clean(cfg.thickness).slice(0, 60),
      dimensions: clean(cfg.dimensions).slice(0, 200),
      engravingRequirement: clean(cfg.engravingRequirement).slice(0, 2000),
      complex3d: cfg.complex3d === true,
      additionalInstructions: clean(cfg.additionalInstructions).slice(0, 2000),
    }
  }

  if (serviceKey === 'furniture') {
    const category = getFurnitureCategory(cfg.category)
    const rawDims = cfg.dimensions && typeof cfg.dimensions === 'object' ? cfg.dimensions : {}
    const dimensions = {}
    if (category) {
      for (const dim of category.dims) {
        const value = toNumOrNull(rawDims[dim.key])
        if (value !== null) dimensions[dim.key] = value
      }
    }
    return {
      category: category?.key ?? '',
      quantity: toNumOrNull(cfg.quantity),
      needsMeasure: cfg.needsMeasure === true,
      dimensions,
      materialPreference: enumValue(FURNITURE_MATERIALS, cfg.materialPreference),
      colourFinish: clean(cfg.colourFinish).slice(0, 120),
      designPreference: enumValue(FURNITURE_DESIGN_PREFERENCES, cfg.designPreference),
      specialRequirements: clean(cfg.specialRequirements).slice(0, 2000),
    }
  }

  if (serviceKey === 'fitouts') {
    const drawings = cfg.drawingsAvailable === true || cfg.drawingsAvailable === 'yes'
      ? 'yes'
      : cfg.drawingsAvailable === false || cfg.drawingsAvailable === 'no'
        ? 'no'
        : 'unknown'
    return {
      propertyType: enumValue(FITOUT_PROPERTY_TYPES, cfg.propertyType),
      areas: pickKeys(FITOUT_AREAS, cfg.areas),
      needsMeasure: cfg.needsMeasure === true,
      floorAreaSqm: toNumOrNull(cfg.floorAreaSqm),
      rooms: toNumOrNull(cfg.rooms),
      drawingsAvailable: drawings,
      finishLevel: enumValue(FITOUT_FINISH_LEVELS, cfg.finishLevel),
      notes: clean(cfg.notes).slice(0, 2000),
    }
  }

  return {}
}
