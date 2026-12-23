// Shared validation for the Project Builder.
// Both the browser wizard and the server use these rules. The server never
// trusts client-calculated totals or unvalidated specifications.

import {
  CNC_MATERIALS,
  CNC_WORK_TYPES,
  FITOUT_AREAS,
  FITOUT_FINISH_LEVELS,
  FITOUT_PROPERTY_TYPES,
  FURNITURE_CATEGORIES,
  FURNITURE_CATEGORY_KEYS,
  FURNITURE_DESIGN_PREFERENCES,
  FURNITURE_MATERIALS,
  KITCHEN_ADDITIONS,
  KITCHEN_LAYOUTS,
  KITCHEN_MEASUREMENT_MODES,
  LIMITS,
  MATERIAL_OPTIONS,
  PROJECT_TYPES,
  SERVICE_KEYS,
  WARDROBE_MEASUREMENT_MODES,
  WARDROBE_OPTIONS,
  WARDROBE_TYPES,
  WORKTOP_OPTIONS,
  getFurnitureCategory,
} from './builder-schema.js'

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const clean = (value) => String(value ?? '').trim()

export function num(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : NaN
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : NaN
  }
  return NaN
}

function checkText(errors, key, value, max, label, { required = false } = {}) {
  const text = clean(value)
  if (required && !text) errors[key] = `${label} is required.`
  else if (text.length > max) errors[key] = `${label} must be ${max} characters or fewer.`
}

function checkPositive(errors, key, value, max, label) {
  const n = num(value)
  if (!Number.isFinite(n)) errors[key] = `${label} is required.`
  else if (n <= 0) errors[key] = `${label} must be greater than zero.`
  else if (n > max) errors[key] = `${label} looks too large — please check the value.`
}

function checkNonNegative(errors, key, value, max, label) {
  const n = num(value)
  if (!Number.isFinite(n)) errors[key] = `${label} is required.`
  else if (n < 0) errors[key] = `${label} cannot be negative.`
  else if (n > max) errors[key] = `${label} looks too large — please check the value.`
}

function checkWholeNumber(errors, key, value, min, max, label) {
  const n = num(value)
  if (!Number.isFinite(n)) errors[key] = `${label} is required.`
  else if (!Number.isInteger(n)) errors[key] = `${label} must be a whole number.`
  else if (n < min) errors[key] = `${label} must be at least ${min}.`
  else if (n > max) errors[key] = `${label} must be ${max} or fewer.`
}

function validArray(list, allowedKeys) {
  const values = Array.isArray(list) ? list : []
  return [...new Set(values.filter((value) => allowedKeys.includes(value)))]
}

function validateKitchens(config, errors) {
  const layoutKeys = KITCHEN_LAYOUTS.map((item) => item.key)
  const modeKeys = KITCHEN_MEASUREMENT_MODES.map((item) => item.key)
  const materialKeys = MATERIAL_OPTIONS.map((item) => item.key)
  const worktopKeys = WORKTOP_OPTIONS.map((item) => item.key)
  const additionKeys = KITCHEN_ADDITIONS.map((item) => item.key)

  if (!layoutKeys.includes(config.layout)) errors.layout = 'Please choose a kitchen layout.'
  if (!modeKeys.includes(config.measurementMode)) {
    errors.measurementMode = 'Please choose how you would like to provide measurements.'
  }
  if (!materialKeys.includes(config.cabinetMaterial)) {
    errors.cabinetMaterial = 'Please choose a cabinet material.'
  }
  if (!worktopKeys.includes(config.worktopMaterial)) {
    errors.worktopMaterial = 'Please choose a worktop material.'
  }

  const simple = isObject(config.simple) ? config.simple : {}
  const advanced = isObject(config.advanced) ? config.advanced : {}

  if (config.measurementMode === 'simple') {
    checkPositive(
      errors,
      'simple.cabinetLength',
      simple.cabinetLength,
      LIMITS.maxLinearMetres,
      'Total cabinet length',
    )
    checkPositive(
      errors,
      'simple.worktopArea',
      simple.worktopArea,
      LIMITS.maxWorktopSqm,
      'Worktop area',
    )
  } else if (config.measurementMode === 'advanced') {
    checkNonNegative(errors, 'advanced.baseLength', advanced.baseLength, LIMITS.maxLinearMetres, 'Base cabinet length')
    checkNonNegative(errors, 'advanced.wallLength', advanced.wallLength, LIMITS.maxLinearMetres, 'Wall cabinet length')
    checkNonNegative(errors, 'advanced.tallLength', advanced.tallLength, LIMITS.maxLinearMetres, 'Tall cabinet length')
    checkPositive(
      errors,
      'advanced.worktopArea',
      advanced.worktopArea,
      LIMITS.maxWorktopSqm,
      'Worktop area',
    )
    checkWholeNumber(errors, 'advanced.drawerUnits', advanced.drawerUnits, 0, LIMITS.maxDrawerUnits, 'Standard drawer units')
    if (
      !errors['advanced.baseLength'] &&
      !errors['advanced.wallLength'] &&
      !errors['advanced.tallLength'] &&
      num(advanced.baseLength) + num(advanced.wallLength) + num(advanced.tallLength) <= 0
    ) {
      errors['advanced.baseLength'] = 'Enter at least one cabinet run length.'
    }
  }

  if (config.additions !== undefined && !Array.isArray(config.additions)) {
    errors.additions = 'Additional requirements must be a list.'
  } else if (Array.isArray(config.additions)) {
    for (const item of config.additions) {
      if (!additionKeys.includes(item)) {
        errors.additions = 'Unknown additional requirement selected.'
        break
      }
    }
  }
  checkText(errors, 'notes', config.notes, LIMITS.maxTextLong, 'Notes')
}

function validateWardrobes(config, errors) {
  const typeKeys = WARDROBE_TYPES.map((item) => item.key)
  const modeKeys = WARDROBE_MEASUREMENT_MODES.map((item) => item.key)
  const materialKeys = MATERIAL_OPTIONS.map((item) => item.key)
  const optionKeys = WARDROBE_OPTIONS.map((item) => item.key)

  if (!typeKeys.includes(config.type)) errors.type = 'Please choose a wardrobe type.'
  if (!modeKeys.includes(config.measurementMode)) {
    errors.measurementMode = 'Please choose how you would like to provide measurements.'
  }
  if (!materialKeys.includes(config.material)) errors.material = 'Please choose a material and finish.'

  const simple = isObject(config.simple) ? config.simple : {}
  const advanced = isObject(config.advanced) ? config.advanced : {}

  if (config.measurementMode === 'simple') {
    checkPositive(errors, 'simple.width', simple.width, LIMITS.maxWardrobeWidthM, 'Width')
    checkPositive(errors, 'simple.height', simple.height, LIMITS.maxWardrobeHeightM, 'Height')
    checkPositive(errors, 'simple.depth', simple.depth, LIMITS.maxWardrobeDepthM, 'Depth')
  } else if (config.measurementMode === 'advanced') {
    checkPositive(errors, 'advanced.depth', advanced.depth, LIMITS.maxWardrobeDepthM, 'Depth')
    const sections = Array.isArray(advanced.sections) ? advanced.sections : []
    if (sections.length === 0) {
      errors['advanced.sections'] = 'Add at least one wardrobe section.'
    } else if (sections.length > LIMITS.maxSections) {
      errors['advanced.sections'] = `A maximum of ${LIMITS.maxSections} sections is supported.`
    } else {
      sections.forEach((section, index) => {
        const safe = isObject(section) ? section : {}
        checkPositive(errors, `advanced.sections.${index}.width`, safe.width, 10, `Section ${index + 1} width`)
        checkPositive(errors, `advanced.sections.${index}.height`, safe.height, LIMITS.maxWardrobeHeightM, `Section ${index + 1} height`)
      })
    }
  }

  if (config.mirrorDoors !== undefined && typeof config.mirrorDoors !== 'boolean') {
    errors.mirrorDoors = 'Mirror door selection is invalid.'
  }
  if (config.options !== undefined && !Array.isArray(config.options)) {
    errors.options = 'Additional options must be a list.'
  } else if (Array.isArray(config.options)) {
    for (const item of config.options) {
      if (!optionKeys.includes(item)) {
        errors.options = 'Unknown wardrobe option selected.'
        break
      }
    }
  }
  checkText(errors, 'notes', config.notes, LIMITS.maxTextLong, 'Notes')
}

function validateCnc(config, errors) {
  const materialKeys = CNC_MATERIALS.map((item) => item.key)
  const workKeys = CNC_WORK_TYPES.map((item) => item.key)

  if (!materialKeys.includes(config.material)) errors.material = 'Please choose a material.'
  if (!Array.isArray(config.workRequired) || config.workRequired.length === 0) {
    errors.workRequired = 'Please select at least one type of work.'
  } else {
    for (const item of config.workRequired) {
      if (!workKeys.includes(item)) {
        errors.workRequired = 'Unknown work type selected.'
        break
      }
    }
  }

  if (Array.isArray(config.workRequired) && config.workRequired.includes('cutting')) {
    checkWholeNumber(errors, 'sheetQuantity', config.sheetQuantity, 1, LIMITS.maxCncSheets, 'Sheet quantity')
  } else if (clean(config.sheetQuantity) !== '') {
    checkWholeNumber(errors, 'sheetQuantity', config.sheetQuantity, 0, LIMITS.maxCncSheets, 'Sheet quantity')
  }

  checkText(errors, 'thickness', config.thickness, 60, 'Material thickness')
  checkText(errors, 'dimensions', config.dimensions, LIMITS.maxTextMedium, 'Sheet dimensions')

  if (Array.isArray(config.workRequired) && config.workRequired.includes('engraving')) {
    checkText(errors, 'engravingRequirement', config.engravingRequirement, LIMITS.maxTextLong, 'Engraving requirement', {
      required: true,
    })
  } else {
    checkText(errors, 'engravingRequirement', config.engravingRequirement, LIMITS.maxTextLong, 'Engraving requirement')
  }

  if (config.complex3d !== undefined && typeof config.complex3d !== 'boolean') {
    errors.complex3d = 'Complex 3D selection is invalid.'
  }
  checkText(errors, 'additionalInstructions', config.additionalInstructions, LIMITS.maxTextLong, 'Additional instructions')
}

function validateFurniture(config, errors) {
  const materialKeys = FURNITURE_MATERIALS.map((item) => item.key)
  const designKeys = FURNITURE_DESIGN_PREFERENCES.map((item) => item.key)

  if (!FURNITURE_CATEGORY_KEYS.includes(config.category)) {
    errors.category = 'Please choose the type of furniture you would like made.'
  }
  checkWholeNumber(errors, 'quantity', config.quantity, 1, LIMITS.maxFurnitureQty, 'Quantity')

  if (config.needsMeasure !== undefined && typeof config.needsMeasure !== 'boolean') {
    errors.needsMeasure = 'Measurement preference is invalid.'
  }

  const category = getFurnitureCategory(config.category)
  if (category && config.needsMeasure !== true) {
    if (category.dims.length > 0) {
      const dims = isObject(config.dimensions) ? config.dimensions : {}
      let provided = 0
      for (const dim of category.dims) {
        const raw = dims[dim.key]
        if (clean(raw) === '') continue
        provided += 1
        const max = dim.key === 'seats' ? LIMITS.maxFurnitureSeats : LIMITS.maxFurnitureCm
        if (dim.key === 'seats') {
          checkWholeNumber(errors, `dimensions.${dim.key}`, raw, 1, max, dim.label)
        } else {
          checkPositive(errors, `dimensions.${dim.key}`, raw, max, dim.label)
        }
      }
      if (provided === 0) {
        errors.dimensions = 'Enter approximate dimensions, or select “I need Renocon to measure”.'
      }
    }
  } else if (category && isObject(config.dimensions)) {
    // Still validate any partially entered values.
    for (const dim of category.dims) {
      const raw = config.dimensions[dim.key]
      if (clean(raw) === '') continue
      const max = dim.key === 'seats' ? LIMITS.maxFurnitureSeats : LIMITS.maxFurnitureCm
      if (dim.key === 'seats') {
        checkWholeNumber(errors, `dimensions.${dim.key}`, raw, 1, max, dim.label)
      } else {
        checkPositive(errors, `dimensions.${dim.key}`, raw, max, dim.label)
      }
    }
  }

  if (!materialKeys.includes(config.materialPreference)) {
    errors.materialPreference = 'Please choose a material preference.'
  }
  checkText(errors, 'colourFinish', config.colourFinish, LIMITS.maxTextShort, 'Colour or finish', {
    required: true,
  })
  if (!designKeys.includes(config.designPreference)) {
    errors.designPreference = 'Please choose a design preference.'
  }
  checkText(errors, 'specialRequirements', config.specialRequirements, LIMITS.maxTextLong, 'Special requirements')

  if (config.category === 'otherCustom' && !clean(config.specialRequirements)) {
    errors.specialRequirements = 'Please describe the custom piece you have in mind.'
  }
}

function validateFitouts(config, errors) {
  const propertyKeys = FITOUT_PROPERTY_TYPES.map((item) => item.key)
  const areaKeys = FITOUT_AREAS.map((item) => item.key)
  const finishKeys = FITOUT_FINISH_LEVELS.map((item) => item.key)

  if (!propertyKeys.includes(config.propertyType)) {
    errors.propertyType = 'Please choose the property type.'
  }
  if (!Array.isArray(config.areas) || config.areas.length === 0) {
    errors.areas = 'Please select at least one area involved.'
  } else {
    for (const item of config.areas) {
      if (!areaKeys.includes(item)) {
        errors.areas = 'Unknown area selected.'
        break
      }
    }
  }
  if (config.needsMeasure !== undefined && typeof config.needsMeasure !== 'boolean') {
    errors.needsMeasure = 'Measurement preference is invalid.'
  }

  if (config.needsMeasure !== true) {
    checkPositive(errors, 'floorAreaSqm', config.floorAreaSqm, LIMITS.maxFitoutSqm, 'Approximate floor area')
  } else if (clean(config.floorAreaSqm) !== '') {
    checkPositive(errors, 'floorAreaSqm', config.floorAreaSqm, LIMITS.maxFitoutSqm, 'Approximate floor area')
  }

  if (clean(config.rooms) !== '') {
    checkWholeNumber(errors, 'rooms', config.rooms, 1, LIMITS.maxFitoutRooms, 'Number of rooms or spaces')
  }
  if (config.drawingsAvailable !== undefined) {
    if (!['yes', 'no', 'unknown', true, false].includes(config.drawingsAvailable)) {
      errors.drawingsAvailable = 'Please indicate whether drawings are available.'
    }
  }
  if (!finishKeys.includes(config.finishLevel)) {
    errors.finishLevel = 'Please choose a finish level.'
  }
  checkText(errors, 'notes', config.notes, LIMITS.maxTextLong, 'Notes')
}

const VALIDATORS = {
  kitchens: validateKitchens,
  wardrobes: validateWardrobes,
  cnc: validateCnc,
  furniture: validateFurniture,
  fitouts: validateFitouts,
}

export function validateServiceConfig(serviceKey, config) {
  const validator = VALIDATORS[serviceKey]
  if (!validator) return { _service: 'Unknown service.' }
  if (!isObject(config)) return { _service: 'Service configuration is missing.' }
  const errors = {}
  validator(config, errors)
  return errors
}

export function isValidServiceConfig(serviceKey, config) {
  return Object.keys(validateServiceConfig(serviceKey, config)).length === 0
}

export function validateProjectType(projectType) {
  return PROJECT_TYPES.some((item) => item.key === projectType)
    ? null
    : 'Please choose a project type.'
}

export function validateServices(services, enabledServices = SERVICE_KEYS) {
  if (!Array.isArray(services) || services.length === 0) {
    return 'Please select at least one service.'
  }
  const allowed = SERVICE_KEYS.filter((key) => enabledServices.includes(key))
  const unique = new Set(services)
  if (unique.size !== services.length) return 'Services must not be duplicated.'
  if (services.some((key) => !allowed.includes(key))) {
    return 'One or more selected services are unavailable.'
  }
  return null
}

export function validateProjectDetails(details) {
  const errors = {}
  const safe = isObject(details) ? details : {}
  checkText(errors, 'location', safe.location, LIMITS.maxTextShort, 'Project location', { required: true })
  checkText(errors, 'address', safe.address, LIMITS.maxTextMedium, 'Project address or area', { required: true })
  checkText(errors, 'budget', safe.budget, 80, 'Budget range')
  checkText(errors, 'notes', safe.notes, LIMITS.maxTextLong, 'Project notes')
  return errors
}

export function normalisePhoneDigits(value) {
  return clean(value).replace(/\D/g, '')
}

export function validateCustomer(customer) {
  const errors = {}
  const safe = isObject(customer) ? customer : {}
  const name = clean(safe.name)
  if (!name) errors.name = 'Please enter your full name.'
  else if (name.length < 2) errors.name = 'Please enter your full name.'
  else if (name.length > 100) errors.name = 'Please keep your name under 100 characters.'

  const email = clean(safe.email)
  if (!email) errors.email = 'Please enter your email address.'
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254) {
    errors.email = 'Please enter a valid email address.'
  }

  const phone = clean(safe.phone)
  const digits = normalisePhoneDigits(phone)
  if (!phone) errors.phone = 'Please enter your phone number.'
  else if (digits.length < 9 || digits.length > 15) {
    errors.phone = 'Please enter a valid phone number, including the country code if needed.'
  }

  const company = clean(safe.company)
  if (company.length > 120) errors.company = 'Please keep the company name under 120 characters.'

  return errors
}
