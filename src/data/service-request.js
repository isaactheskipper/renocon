// Service Request form configuration.
//
// All eight official Renocon services are offered, each with relevant,
// service-specific questions. These are suggested question areas written for
// ordinary customers — they are not assumptions about Renocon's technical
// capabilities and no capabilities, materials or guarantees are claimed.

export const SERVICE_REQUEST_STEPS = [
  { id: 'select-service', label: 'Select a service' },
  { id: 'requirements', label: 'Service requirements' },
  { id: 'project-details', label: 'Project details' },
  { id: 'contact-details', label: 'Contact details' },
  { id: 'review-submit', label: 'Review & submit' },
]

// Questions shown in Step 2, keyed by service name.
export const SERVICE_QUESTIONS = {
  Kitchens: [
    {
      id: 'kitchenRequirements',
      label: 'What kind of kitchen do you need?',
      type: 'textarea',
      required: true,
      placeholder: 'e.g. handleless kitchen with island, cabinetry and worktops',
    },
    {
      id: 'roomDetails',
      label: 'Space or room details',
      type: 'text',
      required: true,
      placeholder: 'e.g. room size, layout, existing features',
    },
    {
      id: 'designPreference',
      label: 'Preferred design',
      type: 'text',
      required: false,
      placeholder: 'e.g. modern, traditional, handleless',
    },
    {
      id: 'otherRequirements',
      label: 'Other requirements',
      type: 'textarea',
      required: false,
    },
  ],
  Wardrobes: [
    {
      id: 'wardrobeType',
      label: 'Wardrobe type',
      type: 'select',
      required: true,
      options: ['Fitted wardrobe', 'Freestanding wardrobe', 'Walk-in wardrobe'],
    },
    {
      id: 'intendedSpace',
      label: 'Intended space',
      type: 'text',
      required: true,
      placeholder: 'e.g. bedroom, hallway, alcove',
    },
    {
      id: 'dimensions',
      label: 'Approximate dimensions',
      type: 'text',
      required: false,
      placeholder: 'e.g. 2.4m wide x 2.2m high',
    },
    {
      id: 'preferences',
      label: 'Preferences',
      type: 'text',
      required: false,
      placeholder: 'e.g. shelves, hanging rails, shoe rack',
    },
  ],
  'CNC Services': [
    {
      id: 'cncDescription',
      label: 'Description of the required CNC work',
      type: 'textarea',
      required: true,
      placeholder: 'e.g. sculpted wall panels, cut components, repeated reliefs',
    },
    {
      id: 'cncMaterial',
      label: 'Material (if known)',
      type: 'text',
      required: false,
      placeholder: 'e.g. MDF, timber, plywood',
    },
    {
      id: 'cncSpecifications',
      label: 'Relevant specifications',
      type: 'text',
      required: false,
      placeholder: 'e.g. panel thickness, quantities, finish',
    },
  ],
  Furniture: [
    {
      id: 'furnitureType',
      label: 'Furniture type',
      type: 'text',
      required: true,
      placeholder: 'e.g. dining table, desk, built-in seating',
    },
    {
      id: 'furnitureUse',
      label: 'Intended use',
      type: 'text',
      required: true,
      placeholder: 'e.g. residential dining room, office reception',
    },
    {
      id: 'furnitureDimensions',
      label: 'Approximate dimensions',
      type: 'text',
      required: false,
      placeholder: 'e.g. 1.6m long x 0.9m wide',
    },
    {
      id: 'furniturePreferences',
      label: 'Design preferences',
      type: 'text',
      required: false,
    },
  ],
  'Interior Fit-outs': [
    {
      id: 'fitoutSpace',
      label: 'Type of space',
      type: 'text',
      required: true,
      placeholder: 'e.g. office, retail, hospitality',
    },
    {
      id: 'fitoutDescription',
      label: 'Description of the required fit-out',
      type: 'textarea',
      required: true,
      placeholder: 'e.g. joinery, finishes and furniture for a new office',
    },
  ],
  Doors: [
    {
      id: 'doorType',
      label: 'Door type',
      type: 'select',
      required: true,
      options: ['Internal door', 'External door', 'Either'],
    },
    {
      id: 'doorLocation',
      label: 'Intended location',
      type: 'text',
      required: true,
      placeholder: 'e.g. front entrance, internal hallway',
    },
    {
      id: 'doorDimensions',
      label: 'Approximate dimensions',
      type: 'text',
      required: false,
      placeholder: 'e.g. 2.1m high x 0.9m wide',
    },
    {
      id: 'doorPreferences',
      label: 'Preferences',
      type: 'text',
      required: false,
    },
  ],
  "Children's Furniture & Toys": [
    {
      id: 'childrensType',
      label: 'Type of furniture or item',
      type: 'text',
      required: true,
      placeholder: 'e.g. nursery bed, play table, toy storage',
    },
    {
      id: 'childrensRequirements',
      label: 'Relevant requirements',
      type: 'textarea',
      required: false,
      placeholder: 'e.g. age range, safety needs, theme',
    },
  ],
  'Reception Desk': [
    {
      id: 'receptionSetting',
      label: 'Intended setting',
      type: 'text',
      required: true,
      placeholder: 'e.g. office reception, salon, showroom',
    },
    {
      id: 'receptionDimensions',
      label: 'Approximate dimensions',
      type: 'text',
      required: false,
      placeholder: 'e.g. 2.4m long x 0.6m deep',
    },
    {
      id: 'receptionRequirements',
      label: 'Design requirements',
      type: 'text',
      required: false,
    },
  ],
}

// Step 3 — general project details questions.
export const PROJECT_DETAILS_QUESTIONS = [
  {
    id: 'location',
    label: 'Project location',
    type: 'text',
    required: true,
    placeholder: 'e.g. Nairobi suburb or town',
  },
  {
    id: 'description',
    label: 'Brief description of the project',
    type: 'textarea',
    required: true,
    placeholder: 'What you would like Renocon to make or install',
  },
  {
    id: 'timeline',
    label: 'Preferred completion timeline',
    type: 'select',
    required: true,
    options: ['As soon as possible', '1–3 months', '3–6 months', '6+ months', 'Flexible'],
  },
  {
    id: 'budget',
    label: 'Approximate budget',
    type: 'select',
    required: false,
    placeholder: 'Optional',
    options: ['Under KES 200,000', 'KES 200,000–500,000', 'KES 500,000–1,000,000', 'Over KES 1,000,000', 'Prefer not to say'],
  },
  {
    id: 'references',
    label: 'Reference photographs or inspiration images',
    type: 'file',
    required: false,
    accept: 'image/*',
    multiple: true,
  },
]

// Step 4 — customer contact details.
export const CONTACT_DETAILS_QUESTIONS = [
  {
    id: 'name',
    label: 'Full name',
    type: 'text',
    required: true,
    autoComplete: 'name',
  },
  {
    id: 'email',
    label: 'Email address',
    type: 'email',
    required: true,
    autoComplete: 'email',
  },
  {
    id: 'phone',
    label: 'Phone number',
    type: 'tel',
    required: true,
    autoComplete: 'tel',
  },
  {
    id: 'preferredContact',
    label: 'Preferred method of contact',
    type: 'select',
    required: true,
    options: ['Email', 'Phone', 'Either'],
  },
]
