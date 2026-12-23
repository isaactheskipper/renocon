// Central pricing configuration for the Renocon Project Builder.
//
// IMPORTANT: every rate in this file is a PROVISIONAL internal assumption,
// not a confirmed Renocon price. The configuration is marked UNAPPROVED and
// must be reviewed and confirmed by Renocon before the feature is made public.
// Rates can be replaced at runtime from the admin dashboard without editing
// the frontend; each saved configuration gets its own version and every
// quotation request stores a snapshot of the version used.

export const DEFAULT_PRICING_VERSION = '2026.1-provisional'

export const DEFAULT_PRICING_CONFIG = {
  version: DEFAULT_PRICING_VERSION,
  status: 'UNAPPROVED',
  currency: 'KES',
  provisional: true,
  notes: [
    'All rates are provisional mid-market assumptions for internal review, not confirmed Renocon prices.',
    'VAT is disabled by default pending confirmation of Renocon’s tax registration and applicable treatment.',
    'Residential fit-out pricing requires a separate confirmed model; commercial rates are never applied to residential fit-outs.',
    'Simple kitchen measurements return a cabinet allowance range and are flagged for assessment.',
    'Furniture prices are indicative starting prices, not fixed quotations; material and dimension multipliers are intentionally not applied.',
  ],
  contingency: {
    maxRate: 0.1,
    appliesWhenIncomplete: true,
    explanation:
      'An indicative allowance has been included because some project specifications are yet to be confirmed. Final pricing may change after assessment.',
  },
  vat: {
    enabled: false,
    rate: 0.16,
    label: 'VAT',
    note: 'Provisional 16% assumption, disabled until Renocon confirms its actual tax registration and applicable treatment.',
  },
  services: {
    kitchens: {
      enabled: true,
      rates: {
        baseCabinetPerLm: 35000,
        wallCabinetPerLm: 27000,
        tallCabinetPerLm: 60000,
        graniteWorktopPerSqm: 24000,
        quartzWorktopPerSqm: 33000,
        drawerUnit: 11500,
      },
    },
    wardrobes: {
      enabled: true,
      rates: {
        materialPerSqm: {
          melamine: 29000,
          paintedMdf: 32000,
          texturedPvc: 37000,
          veneer: 39000,
        },
        mirrorDoorPerSqm: 9000,
      },
    },
    cnc: {
      enabled: true,
      rates: {
        cuttingPerSheet: {
          mdf: 3500,
          acp: 1800,
          pvcFoam: 1800,
        },
        engravingSetup: 2500,
      },
    },
    furniture: {
      enabled: true,
      startingPrices: {
        officeDesk: 35000,
        tvUnit: 55000,
        diningTable6: 65000,
        customBedFrame: 55000,
        sofaSet: 90000,
        storageUnit: 35000,
      },
    },
    fitouts: {
      enabled: true,
      commercialRatesPerSqm: {
        essential: 12000,
        standard: 20000,
        premium: 32000,
      },
      // Deliberately null: no residential rates have been supplied or approved.
      residentialRatesPerSqm: null,
    },
  },
}

export function clonePricingConfig(config = DEFAULT_PRICING_CONFIG) {
  return JSON.parse(JSON.stringify(config))
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function checkNumber(value, path, errors, { allowZero = false } = {}) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    errors.push(`${path} must be a number.`)
    return
  }
  if (allowZero ? value < 0 : value <= 0) {
    errors.push(`${path} must be ${allowZero ? 'zero or greater' : 'greater than zero'}.`)
  }
  if (value > 100000000) {
    errors.push(`${path} is unreasonably large.`)
  }
}

// Validates the editable pricing configuration shape. Returns a list of
// human-readable errors (empty when valid).
export function validatePricingConfig(config) {
  const errors = []
  if (!isPlainObject(config)) return ['Pricing configuration must be an object.']

  if (typeof config.version !== 'string' || !config.version.trim()) {
    errors.push('A pricing version identifier is required.')
  } else if (config.version.length > 60) {
    errors.push('Pricing version must be 60 characters or fewer.')
  }

  if (config.currency !== 'KES') errors.push('Currency must be KES.')
  if (!isPlainObject(config.contingency)) {
    errors.push('Contingency configuration is missing.')
  } else {
    const rate = config.contingency.maxRate
    if (typeof rate !== 'number' || !Number.isFinite(rate) || rate < 0 || rate > 0.1) {
      errors.push('Contingency maximum rate must be between 0 and 10%.')
    }
  }

  if (!isPlainObject(config.vat)) {
    errors.push('VAT configuration is missing.')
  } else {
    if (typeof config.vat.enabled !== 'boolean') errors.push('VAT enabled flag must be true or false.')
    if (
      typeof config.vat.rate !== 'number' ||
      !Number.isFinite(config.vat.rate) ||
      config.vat.rate < 0 ||
      config.vat.rate > 1
    ) {
      errors.push('VAT rate must be between 0 and 100%.')
    }
  }

  if (!isPlainObject(config.services)) {
    errors.push('Service pricing configuration is missing.')
    return errors
  }

  const services = config.services

  if (!isPlainObject(services.kitchens?.rates)) {
    errors.push('Kitchen rates are missing.')
  } else {
    for (const key of [
      'baseCabinetPerLm',
      'wallCabinetPerLm',
      'tallCabinetPerLm',
      'graniteWorktopPerSqm',
      'quartzWorktopPerSqm',
      'drawerUnit',
    ]) {
      checkNumber(services.kitchens.rates[key], `Kitchens · ${key}`, errors)
    }
  }

  if (!isPlainObject(services.wardrobes?.rates)) {
    errors.push('Wardrobe rates are missing.')
  } else {
    for (const key of ['melamine', 'paintedMdf', 'texturedPvc', 'veneer']) {
      checkNumber(services.wardrobes.rates.materialPerSqm?.[key], `Wardrobes · ${key}`, errors)
    }
    checkNumber(services.wardrobes.rates.mirrorDoorPerSqm, 'Wardrobes · mirrorDoorPerSqm', errors)
  }

  if (!isPlainObject(services.cnc?.rates)) {
    errors.push('CNC rates are missing.')
  } else {
    for (const key of ['mdf', 'acp', 'pvcFoam']) {
      checkNumber(services.cnc.rates.cuttingPerSheet?.[key], `CNC · ${key}`, errors)
    }
    checkNumber(services.cnc.rates.engravingSetup, 'CNC · engravingSetup', errors)
  }

  if (!isPlainObject(services.furniture?.startingPrices)) {
    errors.push('Furniture starting prices are missing.')
  } else {
    for (const key of [
      'officeDesk',
      'tvUnit',
      'diningTable6',
      'customBedFrame',
      'sofaSet',
      'storageUnit',
    ]) {
      checkNumber(services.furniture.startingPrices[key], `Furniture · ${key}`, errors)
    }
  }

  if (!isPlainObject(services.fitouts)) {
    errors.push('Fit-out pricing configuration is missing.')
  } else {
    if (!isPlainObject(services.fitouts.commercialRatesPerSqm)) {
      errors.push('Commercial fit-out rates are missing.')
    } else {
      for (const key of ['essential', 'standard', 'premium']) {
        checkNumber(
          services.fitouts.commercialRatesPerSqm[key],
          `Fit-out commercial · ${key}`,
          errors,
        )
      }
    }
    const residential = services.fitouts.residentialRatesPerSqm
    if (residential !== null && residential !== undefined) {
      if (!isPlainObject(residential)) {
        errors.push('Residential fit-out rates must be null or an object.')
      } else {
        for (const key of ['essential', 'standard', 'premium']) {
          if (residential[key] !== undefined) {
            checkNumber(residential[key], `Fit-out residential · ${key}`, errors)
          }
        }
      }
    }
  }

  return errors
}

export function normalisePricingConfig(input) {
  const base = clonePricingConfig(DEFAULT_PRICING_CONFIG)
  const config = clonePricingConfig(input ?? base)
  config.version = String(config.version ?? base.version).trim()
  config.status = config.status || 'UNAPPROVED'
  config.currency = 'KES'
  config.provisional = config.provisional !== false
  for (const key of Object.keys(base.services)) {
    config.services[key] = config.services[key] ?? base.services[key]
    config.services[key].enabled = config.services[key].enabled !== false
  }
  return config
}
