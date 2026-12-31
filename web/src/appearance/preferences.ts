import { isHex } from './colors'

export const FONTS = {
  default: { label: 'LIFEORA default', family: "'Hanken Grotesk Variable'" },
  inter: { label: 'Inter', family: "'Inter Variable'" },
  roboto: { label: 'Roboto', family: "'Roboto Variable'" },
  poppins: { label: 'Poppins', family: "'Poppins'" },
  nunito: { label: 'Nunito', family: "'Nunito Variable'" },
  'dm-sans': { label: 'DM Sans', family: "'DM Sans Variable'" },
  'plus-jakarta-sans': { label: 'Plus Jakarta Sans', family: "'Plus Jakarta Sans Variable'" },
  /** Installed with Windows. Microsoft does not license it for the web, so other devices show the open font Sofia Sans, which has the same three widths. */
  bahnschrift: { label: 'Bahnschrift', family: "'Bahnschrift Variable', 'Bahnschrift'" },
  pixel: { label: 'Pixelify Sans (pixel)', family: "'Pixelify Sans Variable', 'VT323'" },
  retro: { label: 'VT323 (old computer)', family: "'VT323'" },
  'google-sans': { label: 'Google Sans Flex', family: "'Google Sans Flex Variable'" },
  'space-grotesk': { label: 'Space Grotesk', family: "'Space Grotesk Variable'" },
  outfit: { label: 'Outfit', family: "'Outfit Variable'" },
  lexend: { label: 'Lexend (easy to read)', family: "'Lexend Variable'" },
  orbitron: { label: 'Orbitron (space)', family: "'Orbitron Variable'" },
  mono: { label: 'JetBrains Mono (code)', family: "'JetBrains Mono Variable'" },
  caveat: { label: 'Caveat (handwriting)', family: "'Caveat Variable'" },
  system: { label: 'System default', family: 'system-ui' },
}
export const FONT_WIDTHS = { normal: 'Normal', semi: 'Semi-condensed', condensed: 'Condensed' }
export const TEXT_SIZES = { small: 'Small', medium: 'Medium', large: 'Large', xlarge: 'Extra large' }
export const TEXT_WEIGHTS = { light: 'Light', regular: 'Regular', medium: 'Medium' }
export const HEADING_WEIGHTS = { regular: 'Regular', semibold: 'Semi-bold', bold: 'Bold' }
export const HEADING_SIZES = { small: 'Small', medium: 'Medium', large: 'Large' }
export const LINE_SPACINGS = { tight: 'Tight', normal: 'Normal', relaxed: 'Relaxed' }
export const LETTER_SPACINGS = { tight: 'Tight', normal: 'Normal', wide: 'Wide' }
export const THEMES = {
  dark: 'Premium Dark',
  light: 'Light',
  system: 'Match device',
  amoled: 'AMOLED Black',
  midnight: 'Midnight Blue',
  slate: 'Slate Dark',
  warm: 'Warm Neutral',
  forest: 'Forest',
  arctic: 'Arctic',
  plum: 'Plum',
  cherry: 'Dark Cherry',
  coffee: 'Coffee',
  retro: 'Retro Green',
  arcade: 'Arcade Purple',
  mint: 'Mint Light',
  lavender: 'Lavender Light',
  blush: 'Blush Light',
  sky: 'Sky Light',
  custom: 'Custom',
}
export const ACCENTS = { emerald: 'Emerald', blue: 'Blue', purple: 'Purple', teal: 'Teal', rose: 'Rose', orange: 'Orange', mono: 'Monochrome', custom: 'Custom' }
export const BACKGROUNDS = {
  plain: 'Plain',
  gradient: 'Moving gradient',
  aurora: 'Aurora',
  mesh: 'Mesh gradient',
  particles: 'Floating particles',
  glow: 'Soft glow',
  shift: 'Color transitions',
  minimal: 'Minimal grid',
  image: 'My image',
}
export const BUTTON_SHAPES = { square: 'Square', rounded: 'Rounded', pill: 'Pill' }
export const SHADOWS = { none: 'None', soft: 'Soft', medium: 'Medium', strong: 'Strong' }
export const BORDERS = { none: 'None', thin: 'Thin', strong: 'Strong' }
export const DENSITIES = { compact: 'Compact', comfortable: 'Comfortable', spacious: 'Spacious' }
export const SIDEBARS = { plain: 'Plain', raised: 'Raised', tinted: 'Accent tint' }
export const PAGE_WIDTHS = { standard: 'Standard', wide: 'Wide', full: 'Full width' }
export const MOTIONS = { none: 'No animation', subtle: 'Subtle', normal: 'Normal', expressive: 'Expressive' }
/** Each part can be turned off on its own. */
export const MOTION_PARTS = { page: 'Page transitions', hover: 'Hover effects', buttons: 'Button interactions', cards: 'Card animations', loading: 'Loading animations', sidebar: 'Sidebar transitions' }

export type Font = keyof typeof FONTS
export type Theme = keyof typeof THEMES
export type Background = keyof typeof BACKGROUNDS
export type MotionPart = keyof typeof MOTION_PARTS

export interface Preferences {
  bodyFont: Font
  /** "same" follows the body font. */
  headingFont: Font | 'same'
  fontWidth: keyof typeof FONT_WIDTHS
  textSize: keyof typeof TEXT_SIZES
  textWeight: keyof typeof TEXT_WEIGHTS
  headingWeight: keyof typeof HEADING_WEIGHTS
  headingSize: keyof typeof HEADING_SIZES
  lineSpacing: keyof typeof LINE_SPACINGS
  letterSpacing: keyof typeof LETTER_SPACINGS
  theme: Theme
  customBackground: string
  customSurface: string
  customText: string
  accent: keyof typeof ACCENTS
  customAccent: string
  background: Background
  /** Off shows a plain background and keeps the chosen style for later. */
  effects: boolean
  /** null follows the theme. */
  pageColor: string | null
  /** null follows the accent color. */
  gradient: [string, string, string] | null
  intensity: number
  /** 0 keeps the background still. */
  speed: number
  /** Where the uploaded picture is stored. */
  image: string | null
  radius: number
  buttons: keyof typeof BUTTON_SHAPES
  shadow: keyof typeof SHADOWS
  border: keyof typeof BORDERS
  density: keyof typeof DENSITIES
  sidebar: keyof typeof SIDEBARS
  pageWidth: keyof typeof PAGE_WIDTHS
  transparency: number
  blur: number
  motion: keyof typeof MOTIONS
  motionOff: MotionPart[]
}

/** Looks the same as the app did before it could be personalized. */
export const DEFAULTS: Preferences = {
  bodyFont: 'default',
  headingFont: 'same',
  fontWidth: 'normal',
  textSize: 'medium',
  textWeight: 'regular',
  headingWeight: 'semibold',
  headingSize: 'medium',
  lineSpacing: 'normal',
  letterSpacing: 'normal',
  theme: 'dark',
  customBackground: '#101418',
  customSurface: '#1a2027',
  customText: '#eef1f4',
  accent: 'emerald',
  customAccent: '#7fd6a6',
  background: 'plain',
  effects: true,
  pageColor: null,
  gradient: null,
  intensity: 60,
  speed: 40,
  image: null,
  radius: 14,
  buttons: 'rounded',
  shadow: 'none',
  border: 'thin',
  density: 'comfortable',
  sidebar: 'plain',
  pageWidth: 'standard',
  transparency: 0,
  blur: 0,
  motion: 'subtle',
  motionOff: [],
}

export const LIMITS = { intensity: 100, speed: 100, radius: 28, transparency: 60, blur: 24 }
export const imageFolder = (userId: string) => `${userId}/background`
const IMAGE_PATH = /^[0-9a-f-]{36}\/background\/[0-9a-f-]{36}$/

/** Reads saved preferences. Anything missing or unknown becomes the default, so an old or damaged copy never breaks the app. */
export function parsePreferences(saved: unknown): Preferences {
  const from = (typeof saved === 'object' && saved !== null ? saved : {}) as Record<string, unknown>
  const one = <K extends keyof Preferences>(key: K, options: object): Preferences[K] => (typeof from[key] === 'string' && Object.hasOwn(options, from[key]) ? (from[key] as Preferences[K]) : DEFAULTS[key])
  const color = (key: 'customBackground' | 'customSurface' | 'customText' | 'customAccent') => (isHex(from[key]) ? from[key].toLowerCase() : DEFAULTS[key])
  const number = (key: keyof typeof LIMITS) => (typeof from[key] === 'number' && Number.isFinite(from[key]) ? Math.round(Math.min(LIMITS[key], Math.max(0, from[key]))) : DEFAULTS[key])
  const { gradient, image, pageColor, motionOff } = from
  return {
    bodyFont: one('bodyFont', FONTS),
    headingFont: one('headingFont', { ...FONTS, same: true }),
    fontWidth: one('fontWidth', FONT_WIDTHS),
    textSize: one('textSize', TEXT_SIZES),
    textWeight: one('textWeight', TEXT_WEIGHTS),
    headingWeight: one('headingWeight', HEADING_WEIGHTS),
    headingSize: one('headingSize', HEADING_SIZES),
    lineSpacing: one('lineSpacing', LINE_SPACINGS),
    letterSpacing: one('letterSpacing', LETTER_SPACINGS),
    theme: one('theme', THEMES),
    customBackground: color('customBackground'),
    customSurface: color('customSurface'),
    customText: color('customText'),
    accent: one('accent', ACCENTS),
    customAccent: color('customAccent'),
    background: one('background', BACKGROUNDS),
    effects: typeof from.effects === 'boolean' ? from.effects : DEFAULTS.effects,
    pageColor: isHex(pageColor) ? pageColor.toLowerCase() : null,
    gradient: Array.isArray(gradient) && gradient.length === 3 && gradient.every(isHex) ? (gradient.map((item: string) => item.toLowerCase()) as [string, string, string]) : null,
    intensity: number('intensity'),
    speed: number('speed'),
    image: typeof image === 'string' && IMAGE_PATH.test(image) ? image : null,
    radius: number('radius'),
    buttons: one('buttons', BUTTON_SHAPES),
    shadow: one('shadow', SHADOWS),
    border: one('border', BORDERS),
    density: one('density', DENSITIES),
    sidebar: one('sidebar', SIDEBARS),
    pageWidth: one('pageWidth', PAGE_WIDTHS),
    transparency: number('transparency'),
    blur: number('blur'),
    motion: one('motion', MOTIONS),
    motionOff: Array.isArray(motionOff) ? (Object.keys(MOTION_PARTS) as MotionPart[]).filter((part) => motionOff.includes(part)) : [],
  }
}
export const samePreferences = (first: Preferences, second: Preferences) => JSON.stringify(parsePreferences(first)) === JSON.stringify(parsePreferences(second))

export interface SavedTheme {
  name: string
  /** Without the picture, which can be replaced or removed later. */
  look: Preferences
}
export const MAX_THEMES = 20
export function parseThemes(saved: unknown): SavedTheme[] {
  if (!Array.isArray(saved)) return []
  return saved
    .flatMap((item: unknown) => {
      const { name, look } = (typeof item === 'object' && item !== null ? item : {}) as Record<string, unknown>
      return typeof name === 'string' && name.trim() ? [{ name: name.trim().slice(0, 40), look: { ...parsePreferences(look), image: null } }] : []
    })
    .slice(0, MAX_THEMES)
}

/** Complete looks to start from. Some bring a font; the other text settings and the picture stay as they are. */
export const PRESETS: Record<string, Partial<Preferences>> = {
  'LIFEORA Dark': {},
  'Aurora Night': { theme: 'midnight', accent: 'teal', background: 'aurora', transparency: 25, blur: 14, radius: 18, shadow: 'soft' },
  'Violet Mesh': { theme: 'slate', accent: 'purple', background: 'mesh', transparency: 30, blur: 16, radius: 20 },
  'AMOLED Focus': { theme: 'amoled', accent: 'mono', radius: 10, motion: 'none' },
  'Ocean Drift': { theme: 'midnight', accent: 'blue', background: 'particles', sidebar: 'raised' },
  'Rose Glow': { theme: 'dark', accent: 'rose', background: 'glow', radius: 20, buttons: 'pill' },
  'Warm Paper': { theme: 'warm', accent: 'orange', shadow: 'soft', radius: 10 },
  'Clean Light': { theme: 'light', accent: 'blue', shadow: 'soft', background: 'minimal' },
  'Pixel Arcade': { theme: 'arcade', accent: 'purple', bodyFont: 'pixel', headingFont: 'same', radius: 0, buttons: 'square', border: 'strong' },
  'Old Computer': { theme: 'retro', accent: 'emerald', bodyFont: 'retro', headingFont: 'same', radius: 0, buttons: 'square', border: 'strong', motion: 'none' },
  'Soft Phone': { theme: 'slate', accent: 'blue', bodyFont: 'google-sans', headingFont: 'same', radius: 28, buttons: 'pill', border: 'none' },
  'Space Station': { theme: 'midnight', accent: 'teal', headingFont: 'orbitron', background: 'particles', radius: 6 },
  'Deep Forest': { theme: 'forest', accent: 'emerald', background: 'glow', radius: 18 },
  'Cherry Night': { theme: 'cherry', accent: 'rose', background: 'mesh', radius: 18 },
  'Coffee Shop': { theme: 'coffee', accent: 'orange', radius: 12, shadow: 'soft' },
  'Fresh Mint': { theme: 'mint', accent: 'teal', radius: 18, shadow: 'soft' },
  'Lavender Day': { theme: 'lavender', accent: 'purple', radius: 20, shadow: 'soft', buttons: 'pill' },
}
/** The parts of a look that a theme preset replaces. */
export const applyPreset = (current: Preferences, preset: Partial<Preferences>): Preferences => {
  // A font that came with the preset in use leaves with it. One that the person chose stays.
  const last = Object.values(PRESETS).find((one) => one.theme === current.theme && (one.bodyFont ?? one.headingFont) !== undefined && (one.bodyFont ?? current.bodyFont) === current.bodyFont && (one.headingFont ?? current.headingFont) === current.headingFont)
  const bodyFont = last?.bodyFont ? DEFAULTS.bodyFont : current.bodyFont
  const headingFont = last?.headingFont ? DEFAULTS.headingFont : current.headingFont
  const { fontWidth, textSize, textWeight, headingWeight, headingSize, lineSpacing, letterSpacing, image, density, pageWidth } = current
  return { ...DEFAULTS, ...{ bodyFont, headingFont, fontWidth, textSize, textWeight, headingWeight, headingSize, lineSpacing, letterSpacing, image, density, pageWidth }, ...preset }
}

export const STYLES: Record<string, Pick<Preferences, 'radius' | 'buttons' | 'shadow' | 'border' | 'transparency' | 'blur'>> = {
  Minimal: { radius: 6, buttons: 'square', shadow: 'none', border: 'none', transparency: 0, blur: 0 },
  Modern: { radius: 14, buttons: 'rounded', shadow: 'none', border: 'thin', transparency: 0, blur: 0 },
  Glassmorphism: { radius: 20, buttons: 'rounded', shadow: 'soft', border: 'thin', transparency: 45, blur: 18 },
  'Soft UI': { radius: 24, buttons: 'pill', shadow: 'strong', border: 'none', transparency: 0, blur: 0 },
  'Classic Professional': { radius: 4, buttons: 'square', shadow: 'soft', border: 'strong', transparency: 0, blur: 0 },
}
