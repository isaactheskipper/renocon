const BASE = import.meta.env.BASE_URL

// Tier widths mirror scripts/image-manifest.json and public/images/.
export const imageMeta = {
  'lounge-timber-panelling': [720, 1280, 1920],
  'joinery-alcove': [720, 1280, 1920],
  'white-kitchen-island': [720, 1280, 1920],
  'open-plan-workspace': [720, 1280, 1920],
  'open-plan-office': [720, 1280, 1920],
  'fitted-wardrobe': [720, 1280, 1920],
  'sculpted-wall-panels': [720, 1280, 1920],
  'reception-desk': [640, 1280],
  'workspace-kitchen': [720, 1280, 1920],
  'childrens-room': [720, 1280, 1920],
  'kitchen-peninsula': [720, 1280, 1920],
  'kitchen-artwork': [720, 1280, 1920],
  'kitchen-window-counter': [720, 1280, 1920],
  'steel-island-hob': [720, 1280, 1920],
  'handleless-kitchen': [720, 1280, 1920],
  'office-stairs': [720, 1280, 1920],
}

export const logoSrc = `${BASE}images/logo-renocon-480.png`
export const logoSrcSet = [
  `${BASE}images/logo-renocon-240.png 240w`,
  `${BASE}images/logo-renocon-480.png 480w`,
  `${BASE}images/logo-renocon-720.png 720w`,
].join(', ')
