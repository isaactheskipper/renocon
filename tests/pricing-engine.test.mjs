import test from 'node:test'
import assert from 'node:assert/strict'
import { calculateEstimate, formatEstimateTotal, formatKes } from '../shared/pricing-engine.js'
import { DEFAULT_PRICING_CONFIG, clonePricingConfig, validatePricingConfig } from '../shared/pricing-config.js'
import { createEmptyConfigs, createInitialBuilderState } from '../shared/builder-schema.js'

const pricing = () => clonePricingConfig(DEFAULT_PRICING_CONFIG)

function completeKitchen(overrides = {}) {
  return {
    layout: 'straight',
    measurementMode: 'advanced',
    simple: { cabinetLength: '', worktopArea: '' },
    advanced: {
      baseLength: '3',
      wallLength: '2',
      tallLength: '1',
      worktopArea: '4',
      drawerUnits: '2',
    },
    cabinetMaterial: 'melamine',
    worktopMaterial: 'granite',
    additions: [],
    notes: '',
    ...overrides,
  }
}

test('default pricing configuration is provisional, UNAPPROVED, VAT disabled, contingency capped at 10%', () => {
  const cfg = DEFAULT_PRICING_CONFIG
  assert.equal(cfg.status, 'UNAPPROVED')
  assert.equal(cfg.provisional, true)
  assert.equal(cfg.vat.enabled, false)
  assert.equal(cfg.vat.rate, 0.16)
  assert.equal(cfg.contingency.maxRate, 0.1)
  assert.equal(cfg.services.fitouts.residentialRatesPerSqm, null)
  assert.deepEqual(validatePricingConfig(clonePricingConfig(cfg)), [])
})

test('config validation rejects contingency above 10% and non-numeric rates', () => {
  const bad = pricing()
  bad.contingency.maxRate = 0.15
  bad.services.kitchens.rates.baseCabinetPerLm = '35000'
  const errors = validatePricingConfig(bad)
  assert.ok(errors.some((error) => error.includes('Contingency maximum rate must be between 0 and 10%')))
  assert.ok(errors.some((error) => error.includes('Kitchens')))
})

test('kitchen advanced estimate matches component arithmetic with no contingency when complete', () => {
  const estimate = calculateEstimate({ services: ['kitchens'], configs: { kitchens: completeKitchen() } }, pricing())
  // 3×35,000 + 2×27,000 + 1×60,000 + 4×24,000 + 2×11,500 = 338,000
  assert.equal(estimate.baseCost, 338000)
  assert.equal(estimate.contingency.applied, false)
  assert.equal(estimate.contingency.amount, 0)
  assert.equal(estimate.subtotal, 338000)
  assert.equal(estimate.vat.enabled, false)
  assert.equal(estimate.vat.amount, 0)
  assert.equal(estimate.total, 338000)
  assert.equal(estimate.complete, true)
  assert.equal(estimate.manualAssessmentRequired, false)
  assert.equal(estimate.manualReviewRequired, false)
  assert.equal(estimate.hasRange, false)
  assert.equal(estimate.pricingStatus, 'UNAPPROVED')
  assert.equal(estimate.pricingVersion, '2026.1-provisional')
  assert.equal(estimate.services[0].lineItems.length, 5)
  assert.equal(formatEstimateTotal(estimate), 'KES 338,000')
})

test('kitchen simple measurements produce a range and a single 10% contingency (never stacked)', () => {
  const config = completeKitchen({
    measurementMode: 'simple',
    simple: { cabinetLength: '4.5', worktopArea: '3.2' },
    advanced: {},
  })
  const estimate = calculateEstimate({ services: ['kitchens'], configs: { kitchens: config } }, pricing())
  // cabinetry range: 4.5 × 35,000 = 157,500 to 4.5 × 60,000 = 270,000
  // granite worktop: 3.2 × 24,000 = 76,800
  assert.equal(estimate.baseCost, 157500 + 76800)
  assert.equal(estimate.baseCostHigh, 270000 + 76800)
  assert.equal(estimate.contingency.applied, true)
  assert.equal(estimate.contingency.rate, 0.1)
  assert.equal(estimate.contingency.amount, Math.round(234300 * 0.1))
  assert.equal(estimate.contingency.amountHigh, Math.round(346800 * 0.1))
  assert.equal(estimate.subtotal, estimate.baseCost + estimate.contingency.amount)
  assert.equal(estimate.subtotalHigh, estimate.baseCostHigh + estimate.contingency.amountHigh)
  // Contingency is applied on base only — once, not compounded twice.
  assert.equal(estimate.total, Math.round(234300 * 1.1))
  assert.equal(estimate.totalHigh, Math.round(346800 * 1.1))
  assert.equal(estimate.hasRange, true)
  assert.equal(estimate.complete, false)
  assert.equal(estimate.manualAssessmentRequired, false)
  assert.equal(estimate.contingency.amount, 23430)
})

test('VAT is applied to the post-contingency subtotal only when enabled, and contingency never exceeds 10%', () => {
  const withVat = pricing()
  withVat.vat.enabled = true
  // Attempt to inflate contingency beyond the legal cap; engine clamps to 10%.
  withVat.contingency.maxRate = 0.5

  const config = completeKitchen({ additions: ['specialStorage'] })
  const estimate = calculateEstimate({ services: ['kitchens'], configs: { kitchens: config } }, withVat)
  assert.equal(estimate.contingency.rate, 0.1)
  assert.equal(estimate.contingency.applied, true)
  assert.equal(estimate.baseCost, 338000)
  assert.equal(estimate.contingency.amount, 33800)
  assert.equal(estimate.subtotal, 371800)
  assert.equal(estimate.vat.enabled, true)
  assert.equal(estimate.vat.amount, Math.round(371800 * 0.16))
  assert.equal(estimate.total, 371800 + Math.round(371800 * 0.16))
  assert.ok(estimate.unquotedItems.some((item) => item.includes('Special storage requirements')))
  assert.ok(estimate.manualReviewRequired)

  // A complete spec gets no contingency even with VAT enabled.
  const complete = calculateEstimate({ services: ['kitchens'], configs: { kitchens: completeKitchen() } }, withVat)
  assert.equal(complete.contingency.applied, false)
  assert.equal(complete.vat.amount, Math.round(338000 * 0.16))
  assert.equal(complete.total, 338000 + Math.round(338000 * 0.16))
})

test('incomplete specifications without priced items require manual assessment and show no total', () => {
  const empty = createEmptyConfigs()
  const estimate = calculateEstimate({ services: ['kitchens'], configs: empty }, pricing())
  assert.equal(estimate.manualAssessmentRequired, true)
  assert.equal(estimate.hasPricedItems, false)
  assert.equal(estimate.total, 0)
  assert.equal(estimate.totalHigh, 0)
  assert.equal(estimate.baseCost, 0)
  assert.equal(estimate.contingency.applied, false)
  assert.equal(estimate.contingency.amount, 0)
  assert.equal(estimate.vat.amount, 0)
  assert.equal(estimate.hasRange, false)
  assert.equal(formatEstimateTotal(estimate), 'Manual assessment required')
  assert.ok(estimate.incompleteReasons.length > 0)
  assert.ok(estimate.manualReviewReasons.length > 0)
})

test('kitchen "Renocon to measure" is valid without dimensions and referred for manual review', () => {
  const config = completeKitchen({ measurementMode: 'measure', advanced: {} })
  const estimate = calculateEstimate({ services: ['kitchens'], configs: { kitchens: config } }, pricing())
  assert.equal(estimate.manualAssessmentRequired, true)
  assert.equal(estimate.services[0].lineItems.length, 0)
  assert.ok(estimate.unquotedItems.some((item) => item.includes('site measure')))
})

test('wardrobe mirror doors are charged once as an additional line with no double-charging', () => {
  const config = {
    type: 'sliding',
    measurementMode: 'simple',
    simple: { width: '2.4', height: '2', depth: '0.6' },
    advanced: { sections: [{ width: '', height: '' }], depth: '' },
    material: 'melamine',
    mirrorDoors: true,
    options: [],
    notes: '',
  }
  const estimate = calculateEstimate({ services: ['wardrobes'], configs: { wardrobes: config } }, pricing())
  const result = estimate.services[0]
  // 4.8 m² × 29,000 = 139,200; mirror 4.8 m² × 9,000 = 43,200 (once)
  assert.equal(result.lineItems.length, 2)
  assert.equal(result.lineItems[0].amount, 139200)
  assert.equal(result.lineItems[1].amount, 43200)
  assert.equal(result.subtotal, 182400)
  assert.equal(estimate.contingency.applied, false)
  assert.equal(estimate.total, 182400)
  assert.equal(estimate.complete, true)
  // No line item mentions mirror outside the single additional mirror line.
  assert.equal(result.lineItems.filter((item) => /mirror/i.test(item.label)).length, 1)
})

test('wardrobe advanced sums multiple sections and returns range-free totals; missing depth flags contingency', () => {
  const config = {
    type: 'hinged',
    measurementMode: 'advanced',
    simple: { width: '', height: '', depth: '' },
    advanced: {
      sections: [
        { width: '1.2', height: '2.4' },
        { width: '1.2', height: '2.4' },
      ],
      depth: '',
    },
    material: 'paintedMdf',
    mirrorDoors: false,
    options: ['internalDrawers'],
    notes: '',
  }
  const estimate = calculateEstimate({ services: ['wardrobes'], configs: { wardrobes: config } }, pricing())
  // area 5.76 m² × 32,000 = 184,320
  assert.equal(estimate.baseCost, 184320)
  assert.equal(estimate.services[0].lineItems[0].quantity, 5.76)
  assert.equal(estimate.contingency.applied, true)
  assert.equal(estimate.contingency.amount, 18432)
  assert.ok(estimate.incompleteReasons.some((reason) => reason.includes('depth')))
  assert.ok(estimate.unquotedItems.some((item) => item.includes('Internal drawers')))
})

test('CNC cutting is priced per sheet; engraving setup is charged once; complex 3D is manual only', () => {
  const config = {
    material: 'mdf',
    workRequired: ['cutting', 'engraving'],
    sheetQuantity: '5',
    thickness: '18 mm',
    dimensions: '',
    engravingRequirement: 'Logo on panel',
    complex3d: false,
    additionalInstructions: '',
  }
  const estimate = calculateEstimate({ services: ['cnc'], configs: { cnc: config } }, pricing())
  const result = estimate.services[0]
  // 5 × 3,500 = 17,500; engraving setup 2,500
  assert.equal(result.lineItems.find((item) => item.key === 'cutting').amount, 17500)
  assert.equal(result.lineItems.find((item) => item.key === 'engravingSetup').amount, 2500)
  assert.equal(result.subtotal, 20000)
  assert.equal(estimate.contingency.applied, false)
  assert.equal(estimate.total, 20000)

  const complex = calculateEstimate(
    {
      services: ['cnc'],
      configs: {
        cnc: {
          ...config,
          workRequired: ['cutting', 'decorativePatterns'],
          complex3d: true,
        },
      },
    },
    pricing(),
  )
  assert.ok(complex.unquotedItems.some((item) => item.includes('Complex 3D carving')))
  assert.ok(complex.unquotedItems.some((item) => item.includes('Decorative CNC patterns')))
  // Priced cutting still returns a range-less base, plus contingency because specs are incomplete.
  assert.equal(complex.baseCost, 17500)
  assert.equal(complex.contingency.applied, true)
  assert.equal(complex.contingency.amount, 1750)

  const otherMaterial = calculateEstimate(
    {
      services: ['cnc'],
      configs: { cnc: { ...config, material: 'other' } },
    },
    pricing(),
  )
  assert.equal(otherMaterial.services[0].lineItems.length, 1) // engraving only, cutting unquoted
  assert.ok(otherMaterial.unquotedItems.some((item) => item.includes('CNC cutting')))
})

test('furniture is priced as starting price × quantity with no material or dimension multipliers', () => {
  const base = {
    category: 'officeDesk',
    quantity: '2',
    needsMeasure: false,
    dimensions: { lengthCm: '160', depthCm: '70', heightCm: '75' },
    materialPreference: 'melamine',
    colourFinish: 'Oak',
    designPreference: 'minimal',
    specialRequirements: '',
  }
  const cheapMaterial = calculateEstimate({ services: ['furniture'], configs: { furniture: base } }, pricing())
  const premiumMaterial = calculateEstimate(
    {
      services: ['furniture'],
      configs: {
        furniture: {
          ...base,
          materialPreference: 'woodVeneer',
          dimensions: { lengthCm: '300', depthCm: '120', heightCm: '90' },
        },
      },
    },
    pricing(),
  )
  assert.equal(cheapMaterial.baseCost, 70000)
  assert.equal(premiumMaterial.baseCost, 70000)
  assert.equal(cheapMaterial.contingency.applied, false)
  assert.equal(cheapMaterial.total, 70000)

  const missingDims = calculateEstimate(
    {
      services: ['furniture'],
      configs: { furniture: { ...base, needsMeasure: true, dimensions: {} } },
    },
    pricing(),
  )
  assert.equal(missingDims.baseCost, 70000)
  assert.equal(missingDims.contingency.applied, true)
  assert.equal(missingDims.contingency.amount, 7000)
  assert.ok(missingDims.incompleteReasons.some((reason) => reason.includes('measurements to be confirmed')))

  const custom = calculateEstimate(
    {
      services: ['furniture'],
      configs: {
        furniture: {
          ...base,
          category: 'otherCustom',
          dimensions: {},
          specialRequirements: 'Curved reception desk',
        },
      },
    },
    pricing(),
  )
  assert.equal(custom.manualAssessmentRequired, true)
  assert.equal(custom.services[0].lineItems.length, 0)
  assert.equal(custom.total, 0)
  assert.ok(custom.unquotedItems.some((item) => item.includes('Other custom furniture')))
})

test('commercial fit-out uses commercial rates per m²; residential fit-out never borrows commercial rates', () => {
  const office = {
    propertyType: 'office',
    areas: ['reception', 'workspaces'],
    needsMeasure: false,
    floorAreaSqm: '100',
    rooms: '5',
    drawingsAvailable: 'yes',
    finishLevel: 'standard',
    notes: '',
  }
  const commercial = calculateEstimate({ services: ['fitouts'], configs: { fitouts: office } }, pricing())
  assert.equal(commercial.services[0].lineItems[0].amount, 100 * 20000)
  assert.equal(commercial.total, 2000000)
  assert.equal(commercial.complete, true)
  assert.equal(commercial.contingency.applied, false)

  const residential = calculateEstimate(
    {
      services: ['fitouts'],
      configs: { fitouts: { ...office, propertyType: 'residential', floorAreaSqm: '100', finishLevel: 'premium' } },
    },
    pricing(),
  )
  assert.equal(residential.manualAssessmentRequired, true)
  assert.equal(residential.services[0].lineItems.length, 0)
  assert.equal(residential.total, 0)
  assert.ok(residential.unquotedItems.some((item) => item.includes('Residential interior fit-out')))
  assert.ok(residential.incompleteReasons.some((reason) => reason.includes('commercial rates are not applied')))
  assert.notEqual(residential.total, 100 * 32000)
})

test('multi-service estimate sums services, flags manual items and applies one contingency to the combined base', () => {
  const state = createInitialBuilderState()
  const estimate = calculateEstimate(
    {
      services: ['kitchens', 'furniture'],
      configs: {
        kitchens: completeKitchen(),
        furniture: {
          ...state.configs.furniture,
          category: 'tvUnit',
          quantity: '1',
          dimensions: { widthCm: '180', depthCm: '45', heightCm: '55' },
          materialPreference: 'melamine',
          colourFinish: 'Charcoal',
          designPreference: 'contemporary',
        },
      },
    },
    pricing(),
  )
  assert.equal(estimate.services.length, 2)
  assert.equal(estimate.baseCost, 338000 + 55000)
  assert.equal(estimate.contingency.applied, false)
  assert.equal(estimate.total, 393000)
  // Furniture starting prices are always flagged for human review, but complete
  // specifications still get no contingency.
  assert.equal(estimate.manualReviewRequired, true)
  assert.ok(estimate.reviewNotes.some((note) => note.includes('starting price')))

  const incomplete = calculateEstimate(
    {
      services: ['kitchens', 'furniture'],
      configs: {
        kitchens: completeKitchen(),
        furniture: { ...state.configs.furniture, category: 'tvUnit', quantity: '1', needsMeasure: true },
      },
    },
    pricing(),
  )
  assert.equal(incomplete.baseCost, 338000 + 55000)
  assert.equal(incomplete.contingency.applied, true)
  // One contingency applied to combined base, not per service.
  assert.equal(incomplete.contingency.amount, Math.round((338000 + 55000) * 0.1))
  assert.equal(incomplete.total, Math.round((338000 + 55000) * 1.1))
})

test('unknown services and disabled services never produce automatic prices', () => {
  const disabled = pricing()
  disabled.services.cnc.enabled = false
  const estimate = calculateEstimate(
    {
      services: ['cnc'],
      configs: { cnc: { material: 'mdf', workRequired: ['engraving'], engravingRequirement: 'Logo' } },
    },
    disabled,
  )
  assert.equal(estimate.manualAssessmentRequired, true)
  assert.equal(estimate.services[0].lineItems.length, 0)
  assert.ok(estimate.unquotedItems.some((item) => item.includes('unavailable')))
})

test('KES formatting is consistent', () => {
  assert.equal(formatKes(0), 'KES 0')
  assert.equal(formatKes(257730), 'KES 257,730')
  assert.equal(formatKes('not a number'), 'KES 0')
})
