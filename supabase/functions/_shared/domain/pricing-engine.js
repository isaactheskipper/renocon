// Centralised Renocon Project Builder pricing engine.
//
// Pure and deterministic: the same engine powers the browser's live preview
// and the server's authoritative calculation. The server never trusts totals
// sent by the client; it always recalculates from validated specifications and
// the active pricing configuration.

import { DEFAULT_PRICING_CONFIG, clonePricingConfig } from './pricing-config.js'
import {
  CNC_MATERIALS,
  CNC_WORK_TYPES,
  FITOUT_AREAS,
  FITOUT_FINISH_LEVELS,
  FITOUT_PROPERTY_TYPES,
  FURNITURE_CATEGORIES,
  KITCHEN_ADDITIONS,
  KITCHEN_LAYOUTS,
  MATERIAL_OPTIONS,
  SERVICE_DEFINITIONS,
  SERVICE_LABELS,
  WARDROBE_OPTIONS,
  WARDROBE_TYPES,
  WORKTOP_OPTIONS,
  labelFor,
} from './builder-schema.js'

const roundKes = (value) => Math.round(Number.isFinite(value) ? value : 0)

function safeNum(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : 0
  }
  return 0
}

function nonNegative(value) {
  return Math.max(0, safeNum(value))
}

function clean(value) {
  return String(value ?? '').trim()
}

function uniq(list) {
  return [...new Set(list.filter(Boolean))]
}

function makeLine({
  key,
  label,
  detail = '',
  quantity,
  unit,
  unitRate,
  unitRateHigh,
  amount,
  amountHigh,
  note = '',
}) {
  const low = roundKes(amount)
  const high = amountHigh === undefined ? low : roundKes(amountHigh)
  return {
    key,
    label,
    detail,
    quantity,
    unit,
    unitRate: roundKes(unitRate),
    unitRateHigh: unitRateHigh === undefined ? roundKes(unitRate) : roundKes(unitRateHigh),
    amount: low,
    amountHigh: Math.max(low, high),
    note,
  }
}

function baseResult(serviceKey) {
  return {
    key: serviceKey,
    label: SERVICE_LABELS[serviceKey] ?? serviceKey,
    lineItems: [],
    unquotedItems: [],
    incompleteReasons: [],
    reviewNotes: [],
    subtotal: 0,
    subtotalHigh: 0,
    manualOnly: false,
    requiresReview: false,
  }
}

/* ----------------------------------------------------------------------- */
/* Kitchens                                                                 */
/* ----------------------------------------------------------------------- */

function calculateKitchens(config, pricing) {
  const result = baseResult('kitchens')
  const rates = pricing.services.kitchens.rates
  const cfg = config ?? {}
  const layout = cfg.layout
  const mode = cfg.measurementMode
  const additions = Array.isArray(cfg.additions) ? uniq(cfg.additions) : []
  const additionLabels = Object.fromEntries(KITCHEN_ADDITIONS.map((item) => [item.key, item.label]))
  const worktopMaterial = cfg.worktopMaterial

  if (layout === 'notSure') {
    result.incompleteReasons.push('Kitchen layout to be confirmed.')
  } else if (!KITCHEN_LAYOUTS.some((item) => item.key === layout)) {
    result.incompleteReasons.push('Kitchen layout not yet selected.')
  }

  if (!MATERIAL_OPTIONS.some((item) => item.key === cfg.cabinetMaterial)) {
    result.incompleteReasons.push('Cabinet material not yet selected.')
  }

  if (mode === 'measure') {
    result.unquotedItems.push('Kitchen cabinetry and dimensions — Renocon site measure required')
    result.incompleteReasons.push('Kitchen measurements will be taken by Renocon.')
  } else if (mode === 'simple') {
    const simple = cfg.simple ?? {}
    const length = nonNegative(simple.cabinetLength)
    const area = nonNegative(simple.worktopArea)

    if (length > 0) {
      result.lineItems.push(
        makeLine({
          key: 'cabinetry',
          label: 'Kitchen cabinetry — simple measurement range',
          detail: `${trimNumber(length)} lm total cabinet run. Range spans base-cabinet to tall-cabinet rate; wall/base/tall split confirmed at assessment.`,
          quantity: length,
          unit: 'lm',
          unitRate: rates.baseCabinetPerLm,
          unitRateHigh: rates.tallCabinetPerLm,
          amount: length * rates.baseCabinetPerLm,
          amountHigh: length * rates.tallCabinetPerLm,
          note: 'Simple measurements are an allowance range, not a detailed component breakdown.',
        }),
      )
      result.incompleteReasons.push(
        'Simple kitchen measurements — wall, base and tall cabinet split to be confirmed.',
      )
    } else {
      result.incompleteReasons.push('Total kitchen cabinet length not provided.')
    }

    if (area > 0) {
      if (worktopMaterial === 'granite') {
        result.lineItems.push(
          makeLine({
            key: 'worktop',
            label: 'Granite worktop',
            detail: `${trimNumber(area)} m² worktop area`,
            quantity: area,
            unit: 'm²',
            unitRate: rates.graniteWorktopPerSqm,
            amount: area * rates.graniteWorktopPerSqm,
          }),
        )
      } else if (worktopMaterial === 'quartz') {
        result.lineItems.push(
          makeLine({
            key: 'worktop',
            label: 'Quartz worktop',
            detail: `${trimNumber(area)} m² worktop area`,
            quantity: area,
            unit: 'm²',
            unitRate: rates.quartzWorktopPerSqm,
            amount: area * rates.quartzWorktopPerSqm,
          }),
        )
      } else {
        result.unquotedItems.push('Kitchen worktop — material selection to be confirmed')
        result.incompleteReasons.push('Kitchen worktop material to be confirmed.')
      }
    } else if (mode === 'simple') {
      result.incompleteReasons.push('Kitchen worktop area not provided.')
    }
  } else if (mode === 'advanced') {
    const advanced = cfg.advanced ?? {}
    const base = nonNegative(advanced.baseLength)
    const wall = nonNegative(advanced.wallLength)
    const tall = nonNegative(advanced.tallLength)
    const area = nonNegative(advanced.worktopArea)
    const drawers = Math.max(0, Math.floor(nonNegative(advanced.drawerUnits)))

    if (base > 0) {
      result.lineItems.push(
        makeLine({
          key: 'baseCabinets',
          label: 'Base cabinets',
          detail: `${trimNumber(base)} lm`,
          quantity: base,
          unit: 'lm',
          unitRate: rates.baseCabinetPerLm,
          amount: base * rates.baseCabinetPerLm,
        }),
      )
    }
    if (wall > 0) {
      result.lineItems.push(
        makeLine({
          key: 'wallCabinets',
          label: 'Wall cabinets',
          detail: `${trimNumber(wall)} lm`,
          quantity: wall,
          unit: 'lm',
          unitRate: rates.wallCabinetPerLm,
          amount: wall * rates.wallCabinetPerLm,
        }),
      )
    }
    if (tall > 0) {
      result.lineItems.push(
        makeLine({
          key: 'tallCabinets',
          label: 'Tall cabinets',
          detail: `${trimNumber(tall)} lm`,
          quantity: tall,
          unit: 'lm',
          unitRate: rates.tallCabinetPerLm,
          amount: tall * rates.tallCabinetPerLm,
        }),
      )
    }
    if (base + wall + tall <= 0) {
      result.incompleteReasons.push('Cabinet run measurements not yet provided.')
    }

    if (area > 0) {
      if (worktopMaterial === 'granite') {
        result.lineItems.push(
          makeLine({
            key: 'worktop',
            label: 'Granite worktop',
            detail: `${trimNumber(area)} m² worktop area`,
            quantity: area,
            unit: 'm²',
            unitRate: rates.graniteWorktopPerSqm,
            amount: area * rates.graniteWorktopPerSqm,
          }),
        )
      } else if (worktopMaterial === 'quartz') {
        result.lineItems.push(
          makeLine({
            key: 'worktop',
            label: 'Quartz worktop',
            detail: `${trimNumber(area)} m² worktop area`,
            quantity: area,
            unit: 'm²',
            unitRate: rates.quartzWorktopPerSqm,
            amount: area * rates.quartzWorktopPerSqm,
          }),
        )
      } else {
        result.unquotedItems.push('Kitchen worktop — material selection to be confirmed')
        result.incompleteReasons.push('Kitchen worktop material to be confirmed.')
      }
    } else if (mode === 'advanced') {
      result.incompleteReasons.push('Kitchen worktop area not provided.')
    }

    if (drawers > 0) {
      result.lineItems.push(
        makeLine({
          key: 'drawerUnits',
          label: 'Standard drawer units',
          detail: `${drawers} unit${drawers === 1 ? '' : 's'}`,
          quantity: drawers,
          unit: 'unit',
          unitRate: rates.drawerUnit,
          amount: drawers * rates.drawerUnit,
        }),
      )
    }
  } else {
    result.incompleteReasons.push('Kitchen measurements not yet provided.')
    result.unquotedItems.push('Kitchen cabinetry — measurements required for indicative pricing')
  }

  if (additions.length > 0) {
    for (const key of additions) {
      if (additionLabels[key]) {
        result.unquotedItems.push(`${additionLabels[key]} — manual quotation required`)
      }
    }
    result.incompleteReasons.push('Additional kitchen requirements need manual quotation.')
  }

  result.requiresReview = result.unquotedItems.length > 0 || result.incompleteReasons.length > 0
  return result
}

/* ----------------------------------------------------------------------- */
/* Wardrobes                                                                */
/* ----------------------------------------------------------------------- */

function calculateWardrobes(config, pricing) {
  const result = baseResult('wardrobes')
  const rates = pricing.services.wardrobes.rates
  const cfg = config ?? {}
  const type = cfg.type
  const mode = cfg.measurementMode
  const material = cfg.material
  const materialRates = rates.materialPerSqm ?? {}
  const optionLabels = Object.fromEntries(WARDROBE_OPTIONS.map((item) => [item.key, item.label]))
  const options = Array.isArray(cfg.options) ? uniq(cfg.options) : []

  if (type === 'notSure' || !WARDROBE_TYPES.some((item) => item.key === type)) {
    result.incompleteReasons.push('Wardrobe type to be confirmed.')
  } else if (type === 'walkIn') {
    result.incompleteReasons.push('Walk-in wardrobe layout to be confirmed at assessment.')
  }

  let area = 0
  let depthMissing = false

  if (mode === 'measure') {
    result.unquotedItems.push('Wardrobe dimensions — Renocon site measure required')
    result.incompleteReasons.push('Wardrobe measurements will be taken by Renocon.')
  } else if (mode === 'simple') {
    const simple = cfg.simple ?? {}
    const width = nonNegative(simple.width)
    const height = nonNegative(simple.height)
    const depth = nonNegative(simple.depth)
    area = width * height
    if (width <= 0 || height <= 0) {
      result.incompleteReasons.push('Wardrobe width and height to be confirmed.')
    }
    if (depth <= 0) depthMissing = true
  } else if (mode === 'advanced') {
    const advanced = cfg.advanced ?? {}
    const sections = Array.isArray(advanced.sections) ? advanced.sections : []
    if (sections.length === 0) {
      result.incompleteReasons.push('Wardrobe sections not yet provided.')
    } else {
      area = sections.reduce(
        (sum, section) => sum + nonNegative(section?.width) * nonNegative(section?.height),
        0,
      )
      if (area <= 0) result.incompleteReasons.push('Wardrobe section dimensions to be confirmed.')
    }
    if (nonNegative(advanced.depth) <= 0) depthMissing = true
  } else {
    result.incompleteReasons.push('Wardrobe measurements not yet provided.')
    result.unquotedItems.push('Wardrobe storage — dimensions required for indicative pricing')
  }

  if (mode !== 'measure' && depthMissing) {
    result.incompleteReasons.push('Wardrobe depth to be confirmed.')
  }

  if (!MATERIAL_OPTIONS.some((item) => item.key === material)) {
    result.incompleteReasons.push('Wardrobe material not yet selected.')
  } else if (materialRates[material]) {
    if (area > 0) {
      result.lineItems.push(
        makeLine({
          key: 'wardrobeArea',
          label: `Wardrobe — ${labelFor(MATERIAL_OPTIONS, material)}`,
          detail: `${trimNumber(area)} m² front area (width × height, summing all sections)`,
          quantity: Number(area.toFixed(2)),
          unit: 'm²',
          unitRate: materialRates[material],
          amount: area * materialRates[material],
          note: 'Front-area basis; mirror doors, if selected, are charged once as an additional line.',
        }),
      )
    }
  } else {
    result.unquotedItems.push('Wardrobe material — manual pricing required')
    result.incompleteReasons.push('Wardrobe material pricing to be confirmed.')
  }

  if (cfg.mirrorDoors === true) {
    if (area > 0) {
      result.lineItems.push(
        makeLine({
          key: 'mirrorDoors',
          label: 'Mirror doors — additional',
          detail: `${trimNumber(area)} m² mirror door area, charged once`,
          quantity: Number(area.toFixed(2)),
          unit: 'm²',
          unitRate: rates.mirrorDoorPerSqm,
          amount: area * rates.mirrorDoorPerSqm,
          note: 'Additional mirror rate applied once; no duplicate door or mirror charge.',
        }),
      )
    } else {
      result.unquotedItems.push('Mirror doors — area required for pricing')
      result.incompleteReasons.push('Mirror door area to be confirmed.')
    }
  }

  const manualOptions = []
  for (const key of options) {
    if (key === 'hangingSections' || key === 'shelving') {
      result.reviewNotes.push(`${optionLabels[key]} noted and included in the wardrobe specification.`)
    } else if (optionLabels[key]) {
      manualOptions.push(optionLabels[key])
    }
  }
  if (manualOptions.length > 0) {
    for (const label of manualOptions) {
      result.unquotedItems.push(`${label} — manual quotation required`)
    }
    result.incompleteReasons.push('Additional wardrobe options need manual quotation.')
  }

  result.requiresReview = result.unquotedItems.length > 0 || result.incompleteReasons.length > 0
  return result
}

/* ----------------------------------------------------------------------- */
/* CNC Services                                                             */
/* ----------------------------------------------------------------------- */

function calculateCnc(config, pricing) {
  const result = baseResult('cnc')
  const rates = pricing.services.cnc.rates
  const cfg = config ?? {}
  const material = cfg.material
  const work = Array.isArray(cfg.workRequired) ? uniq(cfg.workRequired) : []
  const hasCutting = work.includes('cutting')
  const hasEngraving = work.includes('engraving')
  const materialLabel = labelFor(CNC_MATERIALS, material)

  if (!CNC_MATERIALS.some((item) => item.key === material)) {
    result.incompleteReasons.push('CNC material not yet selected.')
  }
  if (work.length === 0) {
    result.incompleteReasons.push('CNC work requirements not yet selected.')
  }

  if (hasCutting) {
    const sheets = Math.max(0, Math.floor(nonNegative(cfg.sheetQuantity)))
    if (!CNC_MATERIALS.some((item) => item.key === material) || material === 'other') {
      result.unquotedItems.push('CNC cutting — material to be confirmed before pricing')
      result.incompleteReasons.push('CNC material to be confirmed for cutting.')
    } else if (sheets > 0) {
      result.lineItems.push(
        makeLine({
          key: 'cutting',
          label: `CNC cutting — ${materialLabel}`,
          detail: `${sheets} sheet${sheets === 1 ? '' : 's'}${clean(cfg.thickness) ? ` · ${clean(cfg.thickness)} thick` : ''}`,
          quantity: sheets,
          unit: 'sheet',
          unitRate: rates.cuttingPerSheet[material],
          amount: sheets * rates.cuttingPerSheet[material],
        }),
      )
    } else {
      result.incompleteReasons.push('CNC sheet quantity not provided.')
    }
  }

  if (hasEngraving) {
    result.lineItems.push(
      makeLine({
        key: 'engravingSetup',
        label: 'Engraving setup',
        detail: 'One engraving setup per project',
        quantity: 1,
        unit: 'setup',
        unitRate: rates.engravingSetup,
        amount: rates.engravingSetup,
        note: 'Setup charged once. Additional engraving time confirmed at assessment.',
      }),
    )
    if (!clean(cfg.engravingRequirement)) {
      result.incompleteReasons.push('Engraving requirements to be confirmed.')
    }
  }

  if (work.includes('decorativePatterns')) {
    result.unquotedItems.push('Decorative CNC patterns — manual quotation required')
    result.incompleteReasons.push('Decorative CNC patterns require manual quotation.')
  }
  if (work.includes('other')) {
    result.unquotedItems.push('Other custom CNC work — manual quotation required')
    result.incompleteReasons.push('Other custom CNC work requires manual quotation.')
  }
  if (cfg.complex3d === true) {
    result.unquotedItems.push('Complex 3D carving — manual quotation required')
    result.incompleteReasons.push('Complex 3D carving is not priced automatically and requires manual quotation.')
  }
  if (
    material === 'other' &&
    work.length > 0 &&
    !hasCutting &&
    !result.incompleteReasons.includes('CNC material to be confirmed for cutting.')
  ) {
    result.incompleteReasons.push('CNC material to be confirmed at assessment.')
  }

  result.requiresReview = result.unquotedItems.length > 0 || result.incompleteReasons.length > 0
  return result
}

/* ----------------------------------------------------------------------- */
/* Furniture                                                                */
/* ----------------------------------------------------------------------- */

function calculateFurniture(config, pricing) {
  const result = baseResult('furniture')
  const startingPrices = pricing.services.furniture.startingPrices
  const cfg = config ?? {}
  const category = FURNITURE_CATEGORIES.find((item) => item.key === cfg.category)
  const quantity = Math.max(1, Math.floor(nonNegative(cfg.quantity) || 1))

  if (!category) {
    result.incompleteReasons.push('Furniture type not yet selected.')
    result.requiresReview = true
    return result
  }

  if (category.key === 'otherCustom') {
    result.unquotedItems.push('Other custom furniture — manual quotation required')
    result.incompleteReasons.push('Custom furniture requires manual assessment and quotation.')
    result.requiresReview = true
    return result
  }

  const unitRate = startingPrices[category.key]
  if (!unitRate) {
    result.unquotedItems.push(`${category.label} — starting price not configured; manual quotation required`)
    result.incompleteReasons.push(`${category.label} pricing requires manual quotation.`)
  } else {
    result.lineItems.push(
      makeLine({
        key: 'furniture',
        label: `${category.label} — indicative starting price`,
        detail: `${quantity} × starting price${cfg.needsMeasure === true ? ' · dimensions to be measured' : ''}`,
        quantity,
        unit: 'unit',
        unitRate,
        amount: quantity * unitRate,
        note: 'Starting price only, not a fixed quotation. No material or dimension multipliers applied.',
      }),
    )
    result.reviewNotes.push(`${category.label}: indicative starting price only — final quotation after material and design review.`)
  }

  if (cfg.needsMeasure === true) {
    result.incompleteReasons.push(`${category.label}: measurements to be confirmed by Renocon.`)
  } else if (category.dims.length > 0) {
    const dims = cfg.dimensions ?? {}
    const missing = category.dims.filter((dim) => clean(dims[dim.key]) === '')
    if (missing.length > 0) {
      result.incompleteReasons.push(`${category.label}: approximate dimensions to be confirmed.`)
    }
  }

  if (!cfg.materialPreference || cfg.materialPreference === 'notSure') {
    result.incompleteReasons.push(`${category.label}: material preference to be confirmed.`)
  }
  if (!clean(cfg.colourFinish)) {
    result.incompleteReasons.push(`${category.label}: colour or finish to be confirmed.`)
  }
  if (!cfg.designPreference || cfg.designPreference === 'notSure') {
    result.incompleteReasons.push(`${category.label}: design preference to be confirmed.`)
  }
  if (clean(cfg.specialRequirements)) {
    result.reviewNotes.push(`${category.label}: special requirements noted — final quotation may vary.`)
    result.requiresReview = true
  }

  result.requiresReview = result.requiresReview || result.unquotedItems.length > 0 || result.incompleteReasons.length > 0
  return result
}

/* ----------------------------------------------------------------------- */
/* Interior Fit-outs                                                        */
/* ----------------------------------------------------------------------- */

function calculateFitouts(config, pricing) {
  const result = baseResult('fitouts')
  const fitoutRates = pricing.services.fitouts
  const cfg = config ?? {}
  const propertyType = cfg.propertyType
  const areas = Array.isArray(cfg.areas) ? uniq(cfg.areas) : []
  const finishLevel = cfg.finishLevel
  const area = nonNegative(cfg.floorAreaSqm)
  const needsMeasure = cfg.needsMeasure === true

  const propertyDef = FITOUT_PROPERTY_TYPES.find((item) => item.key === propertyType)
  if (!propertyDef) {
    result.incompleteReasons.push('Fit-out property type not yet selected.')
  }
  if (areas.length === 0) {
    result.incompleteReasons.push('Fit-out areas not yet selected.')
  }
  if (!FITOUT_FINISH_LEVELS.some((item) => item.key === finishLevel)) {
    result.incompleteReasons.push('Fit-out finish level not yet selected.')
  }
  if (areas.includes('other')) {
    result.incompleteReasons.push('Other fit-out works scope to be confirmed.')
  }

  if (needsMeasure) {
    result.unquotedItems.push('Interior fit-out — Renocon measure and site assessment required')
    result.incompleteReasons.push('Fit-out measurements will be taken by Renocon.')
  }

  if (propertyType === 'residential') {
    // Residential fit-outs use their own pricing model only. Commercial rates
    // are never substituted. Without configured residential rates the request
    // is referred for manual assessment.
    const residentialRates = fitoutRates.residentialRatesPerSqm
    const rate = residentialRates && finishLevel ? residentialRates[finishLevel] : undefined
    if (!needsMeasure && area > 0 && rate) {
      result.lineItems.push(
        makeLine({
          key: 'fitout',
          label: `Residential fit-out — ${labelFor(FITOUT_FINISH_LEVELS, finishLevel)} finish`,
          detail: `${trimNumber(area)} m² · residential model (separate from commercial rates)`,
          quantity: area,
          unit: 'm²',
          unitRate: rate,
          amount: area * rate,
        }),
      )
    } else {
      result.unquotedItems.push(
        'Residential interior fit-out — separate residential assessment and quotation required',
      )
      result.incompleteReasons.push(
        'Residential fit-outs require a separate pricing model and assessment; commercial rates are not applied.',
      )
    }
  } else if (propertyType === 'office' || propertyType === 'retailCommercial') {
    const rates = fitoutRates.commercialRatesPerSqm ?? {}
    const rate = finishLevel ? rates[finishLevel] : undefined
    if (!needsMeasure && area > 0 && rate) {
      result.lineItems.push(
        makeLine({
          key: 'fitout',
          label: `${labelFor(FITOUT_PROPERTY_TYPES, propertyType)} fit-out — ${labelFor(FITOUT_FINISH_LEVELS, finishLevel)} finish`,
          detail: `${trimNumber(area)} m² · commercial model`,
          quantity: area,
          unit: 'm²',
          unitRate: rate,
          amount: area * rate,
        }),
      )
    } else if (!needsMeasure) {
      if (area <= 0) result.incompleteReasons.push('Fit-out floor area not yet provided.')
      if (!rate) result.incompleteReasons.push('Fit-out finish level not yet selected.')
      result.unquotedItems.push('Interior fit-out — floor area and finish level required for indicative pricing')
    }
  } else if (propertyType === 'other') {
    result.unquotedItems.push('Interior fit-out — property type requires manual assessment')
    result.incompleteReasons.push('Fit-out property type and scope require manual assessment.')
  }

  // Area/rooms completeness for non-measure requests.
  if (!needsMeasure && area <= 0 && propertyType !== 'other' && propertyType !== 'residential') {
    // Already noted above; ensure a single clear reason.
    if (!result.incompleteReasons.includes('Fit-out floor area not yet provided.')) {
      result.incompleteReasons.push('Fit-out floor area not yet provided.')
    }
  }

  result.requiresReview = result.unquotedItems.length > 0 || result.incompleteReasons.length > 0
  return result
}

const CALCULATORS = {
  kitchens: calculateKitchens,
  wardrobes: calculateWardrobes,
  cnc: calculateCnc,
  furniture: calculateFurniture,
  fitouts: calculateFitouts,
}

function trimNumber(value) {
  const rounded = Math.round(value * 100) / 100
  return String(rounded)
}

/* ----------------------------------------------------------------------- */
/* Main entry point                                                         */
/* ----------------------------------------------------------------------- */

export function calculateEstimate(input, pricingInput = DEFAULT_PRICING_CONFIG) {
  const pricing = clonePricingConfig(pricingInput ?? DEFAULT_PRICING_CONFIG)
  const servicesInput = Array.isArray(input?.services) ? uniq(input.services) : []
  const configs = input?.configs ?? {}

  const serviceResults = servicesInput.map((serviceKey) => {
    if (!CALCULATORS[serviceKey]) {
      return {
        ...baseResult(serviceKey),
        incompleteReasons: ['Unknown service selected.'],
        requiresReview: true,
      }
    }
    if (pricing.services?.[serviceKey]?.enabled === false) {
      return {
        ...baseResult(serviceKey),
        incompleteReasons: ['This service is not currently available for automated estimates.'],
        unquotedItems: ['Service unavailable for automated pricing — manual quotation required'],
        requiresReview: true,
      }
    }
    return CALCULATORS[serviceKey](configs[serviceKey], pricing)
  })

  for (const service of serviceResults) {
    service.lineItems = service.lineItems.map((item) => ({
      ...item,
      serviceKey: service.key,
    }))
    service.subtotal = service.lineItems.reduce((sum, item) => sum + item.amount, 0)
    service.subtotalHigh = service.lineItems.reduce((sum, item) => sum + item.amountHigh, 0)
    service.unquotedItems = uniq(service.unquotedItems)
    service.incompleteReasons = uniq(service.incompleteReasons)
    service.reviewNotes = uniq(service.reviewNotes)
    service.manualOnly =
      service.lineItems.length === 0 && (service.unquotedItems.length > 0 || service.incompleteReasons.length > 0)
  }

  const baseCost = serviceResults.reduce((sum, service) => sum + service.subtotal, 0)
  const baseCostHigh = serviceResults.reduce((sum, service) => sum + service.subtotalHigh, 0)
  const hasPricedItems = serviceResults.some((service) => service.lineItems.length > 0)
  const manualAssessmentRequired = !hasPricedItems

  const incompleteReasons = uniq(serviceResults.flatMap((service) => service.incompleteReasons))
  const unquotedItems = uniq(serviceResults.flatMap((service) => service.unquotedItems))
  const reviewNotes = uniq(serviceResults.flatMap((service) => service.reviewNotes))

  const maxContingency = Math.min(0.1, Math.max(0, nonNegative(pricing.contingency?.maxRate ?? 0.1)))
  const contingencyApplied =
    !manualAssessmentRequired && incompleteReasons.length > 0 && maxContingency > 0
  const contingencyRate = contingencyApplied ? maxContingency : 0
  const contingencyAmount = roundKes(baseCost * contingencyRate)
  const contingencyAmountHigh = roundKes(baseCostHigh * contingencyRate)

  const subtotal = baseCost + contingencyAmount
  const subtotalHigh = baseCostHigh + contingencyAmountHigh

  const vatEnabled = pricing.vat?.enabled === true
  const vatRate = Math.min(1, Math.max(0, safeNum(pricing.vat?.rate)))
  const vatAmount = vatEnabled && !manualAssessmentRequired ? roundKes(subtotal * vatRate) : 0
  const vatAmountHigh = vatEnabled && !manualAssessmentRequired ? roundKes(subtotalHigh * vatRate) : 0

  const total = manualAssessmentRequired ? 0 : subtotal + vatAmount
  const totalHigh = manualAssessmentRequired ? 0 : subtotalHigh + vatAmountHigh

  const manualReviewReasons = uniq([
    ...incompleteReasons,
    ...unquotedItems,
    ...serviceResults.filter((service) => service.requiresReview).flatMap((service) => service.reviewNotes),
  ])
  const manualReviewRequired =
    incompleteReasons.length > 0 ||
    unquotedItems.length > 0 ||
    reviewNotes.length > 0 ||
    serviceResults.some((service) => service.requiresReview || service.manualOnly) ||
    manualAssessmentRequired

  return {
    pricingVersion: pricing.version,
    pricingStatus: pricing.status ?? 'UNAPPROVED',
    currency: 'KES',
    calculatedAt: new Date().toISOString(),
    services: serviceResults,
    selectedServices: servicesInput,
    baseCost: manualAssessmentRequired ? 0 : baseCost,
    baseCostHigh: manualAssessmentRequired ? 0 : baseCostHigh,
    contingency: {
      rate: contingencyRate,
      maxRate: maxContingency,
      applied: contingencyApplied,
      amount: manualAssessmentRequired ? 0 : contingencyAmount,
      amountHigh: manualAssessmentRequired ? 0 : contingencyAmountHigh,
      explanation: contingencyApplied
        ? clean(pricing.contingency?.explanation) ||
          'An indicative allowance has been included because some project specifications are yet to be confirmed. Final pricing may change after assessment.'
        : '',
    },
    subtotal: manualAssessmentRequired ? 0 : subtotal,
    subtotalHigh: manualAssessmentRequired ? 0 : subtotalHigh,
    vat: {
      enabled: vatEnabled,
      rate: vatRate,
      label: pricing.vat?.label ?? 'VAT',
      amount: vatAmount,
      amountHigh: vatAmountHigh,
      note: clean(pricing.vat?.note),
      treatment: vatEnabled
        ? `VAT included at ${Math.round(vatRate * 100)}% (configuration ${pricing.version}).`
        : 'VAT is not currently applied. Treatment is subject to confirmation of Renocon’s tax registration and applicable tax treatment.',
    },
    total,
    totalHigh,
    hasPricedItems,
    manualAssessmentRequired,
    manualReviewRequired,
    manualReviewReasons,
    incompleteReasons,
    unquotedItems,
    reviewNotes,
    complete: incompleteReasons.length === 0,
    hasRange: !manualAssessmentRequired && (totalHigh !== total || baseCostHigh !== baseCost),
    disclaimer:
      'This is an indicative estimate only, not a confirmed quotation. Final pricing is subject to Renocon assessment and confirmation of specifications, materials and measurements.',
  }
}

export function formatKes(amount) {
  const value = Math.round(Number(amount) || 0)
  return `KES ${value.toLocaleString('en-KE')}`
}

export function formatEstimateTotal(estimate) {
  if (!estimate) return ''
  if (estimate.manualAssessmentRequired) return 'Manual assessment required'
  if (estimate.hasRange) {
    return `${formatKes(estimate.total)} – ${formatKes(estimate.totalHigh)}`
  }
  return formatKes(estimate.total)
}

export { SERVICE_DEFINITIONS }
