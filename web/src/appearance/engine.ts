import { contrast, extremeFor, luminance, mix, readable, worstContrast } from './colors'
import { FONTS, type Font, type Preferences } from './preferences'

interface Tones {
  bg: string
  surface: string
  raised: string
  line: string
  control: string
  ink: string
  muted: string
  bar: string
  danger: string
}
const DARK: Tones = { bg: '#0d1522', surface: '#142033', raised: '#1c2b42', line: '#263750', control: '#5b7090', ink: '#e8eef6', muted: '#9aabc1', bar: '#5b779c', danger: '#ff9a94' }
const LIGHT: Tones = { bg: '#f3f6f9', surface: '#ffffff', raised: '#e9eff5', line: '#dbe3ec', control: '#7888a0', ink: '#131f31', muted: '#55657b', bar: '#7a90ae', danger: '#b3322c' }
const TONES: Record<Exclude<Preferences['theme'], 'system' | 'custom'>, Tones> = {
  dark: DARK,
  light: LIGHT,
  amoled: { bg: '#000000', surface: '#0b0b0d', raised: '#1a1a1e', line: '#26262b', control: '#6a6a74', ink: '#f2f2f4', muted: '#a5a5ae', bar: '#6b6b76', danger: '#ff9a94' },
  midnight: { bg: '#0a1130', surface: '#111b45', raised: '#1b285c', line: '#26356f', control: '#6274b8', ink: '#e9edff', muted: '#a3b0dc', bar: '#5f74bd', danger: '#ff9ca0' },
  slate: { bg: '#16191d', surface: '#20242a', raised: '#2c3139', line: '#363c46', control: '#727b89', ink: '#eceef1', muted: '#a8afba', bar: '#717b8a', danger: '#ff9d94' },
  warm: { bg: '#f6f1e9', surface: '#fffcf7', raised: '#efe6d9', line: '#e3d8c8', control: '#93836d', ink: '#2b241c', muted: '#6b5f50', bar: '#a3917a', danger: '#a93226' },
  forest: { bg: '#0c1a14', surface: '#13261d', raised: '#24362d', line: '#31433a', control: '#708077', ink: '#e6f2ea', muted: '#9db8a8', bar: '#728279', danger: '#ff9a94' },
  arctic: { bg: '#242b38', surface: '#2e3646', raised: '#3d4554', line: '#49505e', control: '#828793', ink: '#eceff4', muted: '#b3bfd1', bar: '#848994', danger: '#ffa8a3' },
  plum: { bg: '#1a1024', surface: '#271836', raised: '#372946', line: '#433551', control: '#80748c', ink: '#f2eafa', muted: '#bda9d1', bar: '#82778e', danger: '#ff9aa4' },
  cherry: { bg: '#1c0d12', surface: '#2b151c', raised: '#3c262d', line: '#483339', control: '#867278', ink: '#fae9ed', muted: '#cda7b1', bar: '#88747a', danger: '#ffa19a' },
  coffee: { bg: '#1c1410', surface: '#2a1f19', raised: '#3a2f29', line: '#463c35', control: '#837972', ink: '#f5ebe3', muted: '#c4ae9f', bar: '#857b74', danger: '#ff9f94' },
  retro: { bg: '#071208', surface: '#0e1e10', raised: '#1d2f1e', line: '#283c29', control: '#607d5f', ink: '#c9f7c4', muted: '#86bb84', bar: '#628061', danger: '#ff9a8c' },
  arcade: { bg: '#120b2e', surface: '#1d1445', raised: '#2e2554', line: '#3b325f', control: '#7b7397', ink: '#f3edff', muted: '#b3a4e0', bar: '#7d7699', danger: '#ff94b0' },
  mint: { bg: '#eef7f2', surface: '#ffffff', raised: '#eceeed', line: '#dee1e0', control: '#97a19c', ink: '#12291f', muted: '#4c6659', bar: '#949f9a', danger: '#b3322c' },
  lavender: { bg: '#f4f1fb', surface: '#ffffff', raised: '#ededef', line: '#e0dfe3', control: '#9e9aa7', ink: '#221a38', muted: '#62577c', bar: '#9c98a5', danger: '#b0304a' },
  blush: { bg: '#fbf0f2', surface: '#ffffff', raised: '#efeced', line: '#e2dee0', control: '#a5989c', ink: '#33161e', muted: '#7a5360', bar: '#a3969a', danger: '#ab2b2b' },
  sky: { bg: '#ecf5fc', surface: '#ffffff', raised: '#ecedef', line: '#dde0e3', control: '#959fa7', ink: '#0f2436', muted: '#4b6479', bar: '#939ca5', danger: '#b3322c' },
}
/** For dark and light surroundings. */
export const ACCENT_TONES: Record<Exclude<Preferences['accent'], 'custom'>, [string, string]> = {
  emerald: ['#7fd6a6', '#1a7549'],
  blue: ['#7db4ff', '#1d5fc4'],
  purple: ['#bda2ff', '#6a3fc9'],
  teal: ['#5fd4d0', '#0c716f'],
  rose: ['#ff9fb8', '#b52a56'],
  orange: ['#ffb174', '#a84a0b'],
  mono: ['#e4e7ec', '#30363f'],
}

function customTones({ customBackground, customSurface, customText }: Preferences): Tones {
  // No text reads well on a medium color, so the page moves away from the middle and a card on the other side of the scale is pulled back.
  const far = extremeFor([customBackground])
  let bg = customBackground
  for (let share = 0.05; contrast(far, bg) < 8 && share <= 1; share += 0.05) bg = mix(customBackground, far === '#ffffff' ? '#000000' : '#ffffff', share)
  let surface = customSurface
  for (let share = 0.1; contrast(far, surface) < 7 && share <= 1; share += 0.1) surface = mix(customSurface, bg, share)
  const grounds = [bg, surface]
  const ink = readable(customText, grounds, 7)
  return { bg, surface, raised: mix(surface, ink, 0.09), line: mix(surface, ink, 0.16), control: readable(mix(surface, ink, 0.4), grounds, 3), ink, muted: mix(ink, bg, 0.3), bar: mix(surface, ink, 0.42), danger: luminance(bg) > 0.18 ? '#b3322c' : '#ff9a94' }
}

const WIDTHS = { normal: ['100%', "'Sofia Sans Variable'"], semi: ['87.5%', "'Sofia Sans Semi Condensed Variable'"], condensed: ['75%', "'Sofia Sans Condensed Variable'"] } as const
export function fontStack(font: Font, width: Preferences['fontWidth'] = 'normal'): string {
  const fallback = font === 'bahnschrift' ? `, ${WIDTHS[width][1]}` : ''
  return `${FONTS[font].family}${fallback}, 'Noto Sans Bengali', system-ui, sans-serif`
}

const SPEEDS = { none: 0, subtle: 0.15, normal: 0.24, expressive: 0.4 }
const LIFTS = { none: 0, subtle: 0, normal: -2, expressive: -4 }
const PRESSES = { none: 1, subtle: 0.985, normal: 0.97, expressive: 0.94 }
const RISES = { none: 0, subtle: 4, normal: 10, expressive: 22 }
/** The most of the picture or color layers that can show at full intensity. Text colors adapt to what is left. */
const STRONGEST = { image: 0.45, other: 0.5 }

/** The colors and what they become where they overlap. */
const blends = ([a, b, c]: string[]) => (a && b && c ? [a, b, c, mix(a, b, 0.5), mix(b, c, 0.5), mix(a, c, 0.5)] : [])

export interface Look {
  scheme: 'dark' | 'light'
  /** CSS custom properties, the same names as in tokens.css. */
  vars: Record<string, string>
  background: Preferences['background']
}

export function lookOf(prefs: Preferences, systemIsLight: boolean, hasImage = false): Look {
  const tones = prefs.theme === 'custom' ? customTones(prefs) : TONES[prefs.theme === 'system' ? (systemIsLight ? 'light' : 'dark') : prefs.theme]
  const { surface, raised, line, bar } = tones
  const light = luminance(tones.bg) > 0.18
  // A page color of the other brightness would hide the text, so it is pulled back towards the theme.
  let bg = prefs.pageColor ?? tones.bg
  for (let share = 0.1; prefs.pageColor && contrast(extremeFor([tones.bg]), bg) < 8 && share <= 1; share += 0.1) bg = mix(prefs.pageColor, tones.bg, share)

  const chosen = prefs.accent === 'custom' ? prefs.customAccent : ACCENT_TONES[prefs.accent][light ? 1 : 0]
  const background = !prefs.effects || (prefs.background === 'image' && !hasImage) ? 'plain' : prefs.background
  const layers = prefs.gradient ?? [chosen, mix(chosen, light ? '#3b6fd4' : '#5a7dff', 0.6), mix(chosen, light ? '#a03fc0' : '#c06bff', 0.5)]
  // Nothing is known about a picture, so it is treated as if it held both black and white.
  const reached = background === 'plain' ? [] : background === 'image' ? ['#000000', '#ffffff'] : blends(layers)
  let strength = (prefs.intensity / 100) * STRONGEST[background === 'image' ? 'image' : 'other']
  const composites = () => reached.map((color) => mix(bg, color, strength))
  while (strength > 0.02 && reached.length && worstContrast(extremeFor([tones.bg]), composites()) < 6) strength -= 0.02
  const pages = [bg, ...composites()]
  let alpha = background === 'plain' ? 1 : 1 - prefs.transparency / 100
  const cardsOf = () => pages.map((page) => mix(page, surface, alpha))
  while (alpha < 1 && worstContrast(extremeFor([tones.bg]), cardsOf()) < 5.5) alpha = Math.min(1, alpha + 0.05)
  const cards = cardsOf()
  const grounds = [...pages, ...cards, surface]

  const ink = readable(tones.ink, [...grounds, raised], 5.5)
  const muted = readable(tones.muted, grounds, 4.5)
  // The tint behind the current page gets weaker until the accent can be read on it.
  let tint = light ? 0.13 : 0.2
  const softOf = () => (prefs.accent !== 'emerald' || tint === 0 ? mix(surface, chosen, tint) : tones === DARK ? '#1b3a3a' : tones === LIGHT ? '#dff2e7' : mix(surface, chosen, tint))
  while (tint > 0 && worstContrast(readable(chosen, [...grounds, softOf()], 4.5), [...grounds, softOf()]) < 4.5) tint = Math.max(0, tint - 0.03)
  const soft = softOf()
  const accent = readable(chosen, [...grounds, soft], 4.5)
  const danger = readable(tones.danger, grounds, 4.5)
  const onAccent = contrast('#ffffff', accent) >= 4.5 ? '#ffffff' : readable(mix(accent, '#000000', 0.82), [accent], 7)

  const motion = prefs.motion
  const on = (part: Preferences['motionOff'][number]) => motion !== 'none' && !prefs.motionOff.includes(part)
  const time = (part: Preferences['motionOff'][number]) => `${on(part) ? SPEEDS[motion] : 0}s`
  const radius = prefs.radius
  const size = { small: 0.92, medium: 1, large: 1.12, xlarge: 1.25 }[prefs.textSize]
  const density = { compact: [14, 10, 7, 38], comfortable: [20, 16, 11, 44], spacious: [28, 24, 15, 50] }[prefs.density]
  const depth = light ? [0.07, 0.11, 0.18] : [0.25, 0.38, 0.55]
  const shadow = { none: 'none', soft: `0 2px 10px rgb(0 0 0 / ${depth[0]})`, medium: `0 6px 22px rgb(0 0 0 / ${depth[1]})`, strong: `0 14px 40px rgb(0 0 0 / ${depth[2]})` }[prefs.shadow]
  const heading = prefs.headingFont === 'same' ? prefs.bodyFont : prefs.headingFont
  return {
    scheme: light ? 'light' : 'dark',
    background,
    vars: {
      'color-scheme': light ? 'light' : 'dark',
      '--bg': bg,
      '--surface': surface,
      '--raised': raised,
      '--line': line,
      '--control-line': readable(tones.control, [bg, surface], 3),
      '--ink': ink,
      '--muted': muted,
      '--accent': accent,
      '--on-accent': onAccent,
      '--accent-soft': soft,
      '--bar': bar,
      '--danger': danger,
      '--card': alpha === 1 ? surface : `color-mix(in srgb, ${surface} ${Math.round(alpha * 100)}%, transparent)`,
      '--glass': alpha < 1 && prefs.blur ? `blur(${prefs.blur}px)` : 'none',
      '--sidebar-bg': { plain: background === 'plain' ? 'transparent' : `color-mix(in srgb, ${bg} 55%, transparent)`, raised: surface, tinted: mix(bg, chosen, light ? 0.08 : 0.1) }[prefs.sidebar],
      '--font': fontStack(prefs.bodyFont, prefs.fontWidth),
      '--font-heading': fontStack(heading, prefs.fontWidth),
      '--font-width': prefs.bodyFont === 'bahnschrift' ? WIDTHS[prefs.fontWidth][0] : '100%',
      '--heading-width': heading === 'bahnschrift' ? WIDTHS[prefs.fontWidth][0] : '100%',
      '--text-scale': String(size),
      '--weight-shift': { light: '-100', regular: '0', medium: '100' }[prefs.textWeight],
      '--heading-shift': { regular: '-150', semibold: '0', bold: '100' }[prefs.headingWeight],
      '--heading-scale': { small: '0.88', medium: '1', large: '1.18' }[prefs.headingSize],
      '--leading': { tight: '1.35', normal: '1.5', relaxed: '1.75' }[prefs.lineSpacing],
      '--tracking': { tight: '-0.012em', normal: '0em', wide: '0.03em' }[prefs.letterSpacing],
      '--radius': `${radius}px`,
      '--radius-small': `${Math.round(Math.min(radius * 0.64, 14))}px`,
      '--radius-button': { square: '3px', rounded: '9px', pill: '999px' }[prefs.buttons],
      '--shadow': shadow,
      '--card-line': prefs.border === 'none' ? 'transparent' : prefs.border === 'strong' ? readable(tones.control, [bg, surface], 3) : line,
      '--card-pad': `${density[0]}px`,
      '--gap': `${density[1]}px`,
      '--row': `${density[2]}px`,
      '--control': `${density[3]}px`,
      '--page-width': { standard: '1180px', wide: '1480px', full: 'none' }[prefs.pageWidth],
      '--t-hover': time('hover'),
      '--t-button': time('buttons'),
      '--t-card': time('cards'),
      '--t-sidebar': time('sidebar'),
      '--t-page': on('page') ? `${SPEEDS[motion] * 1.4}s` : '0s',
      '--lift': `${on('hover') ? LIFTS[motion] : 0}px`,
      '--press': String(on('buttons') ? PRESSES[motion] : 1),
      '--rise': `${RISES[motion]}px`,
      '--page-a': on('page') ? 'page-a' : 'none',
      '--page-b': on('page') ? 'page-b' : 'none',
      '--card-in': on('cards') ? 'card-in' : 'none',
      '--loading': on('loading') ? 'loading' : 'none',
      '--layer-1': layers[0] ?? chosen,
      '--layer-2': layers[1] ?? chosen,
      '--layer-3': layers[2] ?? chosen,
      '--strength': strength.toFixed(3),
      // 100 is fastest. Still backgrounds are paused, not removed.
      '--drift': `${(prefs.speed ? 12 + (100 - prefs.speed) * 0.6 : 60).toFixed(1)}s`,
      '--drifting': prefs.speed && motion !== 'none' ? 'running' : 'paused',
    },
  }
}
