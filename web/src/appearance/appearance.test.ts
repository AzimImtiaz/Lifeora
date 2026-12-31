import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { contrast, mix, worstContrast } from './colors'
import { fontStack, lookOf } from './engine'
import { ACCENTS, BACKGROUNDS, DEFAULTS, FONTS, PRESETS, STYLES, THEMES, applyPreset, parsePreferences, parseThemes, samePreferences, type Preferences } from './preferences'

const keys = <T extends object>(value: T) => Object.keys(value) as (keyof T)[]
const v = (look: ReturnType<typeof lookOf>, name: string) => look.vars[name] ?? ''

/** Every color that can end up behind text: the page, what the background adds to it, and cards over both. */
function grounds(prefs: Preferences, systemIsLight = false) {
  const look = lookOf(prefs, systemIsLight, true)
  const strength = Number(v(look, '--strength'))
  const layers = look.background === 'plain' ? [] : look.background === 'image' ? ['#000000', '#ffffff', '#808080', '#ff0000', '#0000ff'] : ['--layer-1', '--layer-2', '--layer-3'].map((name) => v(look, name))
  const pages = [v(look, '--bg'), ...layers.map((color) => mix(v(look, '--bg'), color, strength))]
  const alpha = Number(/(\d+)%/.exec(v(look, '--card'))?.[1] ?? 100) / 100
  return { look, all: [...pages, ...pages.map((page) => mix(page, v(look, '--surface'), alpha))] }
}
function expectReadable(prefs: Preferences, systemIsLight = false) {
  const { look, all } = grounds(prefs, systemIsLight)
  const note = JSON.stringify(prefs)
  for (const name of ['--ink', '--muted', '--accent', '--danger']) expect(worstContrast(v(look, name), all), `${name} ${note}`).toBeGreaterThanOrEqual(4.45)
  expect(contrast(v(look, '--on-accent'), v(look, '--accent')), `button ${note}`).toBeGreaterThanOrEqual(4.5)
  expect(contrast(v(look, '--accent'), v(look, '--accent-soft')), `navigation ${note}`).toBeGreaterThanOrEqual(4.45)
  expect(contrast(v(look, '--control-line'), v(look, '--bg')), `controls ${note}`).toBeGreaterThanOrEqual(3)
}

describe('readable text', () => {
  it('holds for every theme, accent and background at full strength', () => {
    for (const theme of keys(THEMES))
      for (const accent of keys(ACCENTS))
        for (const background of keys(BACKGROUNDS))
          for (const transparency of [0, 60]) expectReadable({ ...DEFAULTS, theme, accent, background, transparency, intensity: 100 }, theme === 'system')
  })
  it('holds for the most awkward colors a person can pick', () => {
    const colors = ['#000000', '#ffffff', '#808080', '#ff0000', '#ffff00', '#0000ff', '#00ff00', '#777777']
    for (const one of colors)
      for (const two of colors) {
        expectReadable({ ...DEFAULTS, theme: 'custom', customBackground: one, customSurface: two, customText: one, accent: 'custom', customAccent: two, background: 'mesh', intensity: 100, transparency: 60 })
        for (const theme of ['dark', 'light'] as const) expectReadable({ ...DEFAULTS, theme, pageColor: one, accent: 'custom', customAccent: one, background: 'aurora', gradient: [two, one, two], intensity: 100, transparency: 60 })
      }
  })
  it('holds for every preset', () => {
    for (const preset of Object.values(PRESETS)) for (const style of Object.values(STYLES)) expectReadable({ ...applyPreset(DEFAULTS, preset), ...style, intensity: 100 })
  })
})

it('keeps the original look by default, the same as in tokens.css', () => {
  const css = readFileSync(resolve(import.meta.dirname, '../styles/tokens.css'), 'utf8')
  const [dark = '', light = ''] = css.split("[data-theme='light']")
  const read = (block: string) => Object.fromEntries([...block.matchAll(/(--[\w-]+): ([^;]+);/g)].map(([, name = '', value = '']) => [name, value]))
  for (const [theme, tokens] of [['dark', read(dark)], ['light', { ...read(dark), ...read(light) }]] as const) {
    const { vars } = lookOf({ ...DEFAULTS, theme }, false)
    for (const [name, value] of Object.entries(vars)) {
      if (/^--(layer|strength|drift)/.test(name) || name === 'color-scheme') continue
      const follow = (text = ''): string => { const other = /^var\((--[\w-]+)\)$/.exec(text)?.[1]; return other ? follow(tokens[other]) : text }
      if (['--on-accent', '--accent-soft'].includes(name)) expect(contrast(value, follow(tokens[name])), `${theme} ${name}`).toBeLessThan(1.12)
      else expect(value, `${theme} ${name}`).toBe(follow(tokens[name]))
    }
  }
})

it('lets a font leave with the preset that brought it, and keeps a chosen one', () => {
  const use = (from: Preferences, name: string) => applyPreset(from, PRESETS[name] ?? {})
  const arcade = use(DEFAULTS, 'Pixel Arcade')
  expect([arcade.bodyFont, arcade.theme]).toEqual(['pixel', 'arcade'])
  expect(use(arcade, 'LIFEORA Dark')).toEqual(DEFAULTS)
  expect(use(arcade, 'Old Computer').bodyFont).toBe('retro')
  expect(use({ ...DEFAULTS, bodyFont: 'pixel', headingFont: 'outfit' }, 'Deep Forest')).toMatchObject({ bodyFont: 'pixel', headingFont: 'outfit' })
  expect(use(use({ ...DEFAULTS, bodyFont: 'inter' }, 'Space Station'), 'Coffee Shop')).toMatchObject({ bodyFont: 'inter', headingFont: 'same' })
})
it('has a font file in the app for every font it names', () => {
  const css = readFileSync(resolve(import.meta.dirname, '../styles/fonts.css'), 'utf8')
  for (const [, path = ''] of css.matchAll(/url\('([^']+)'\)/g)) expect(readFileSync(resolve(import.meta.dirname, '../styles', path)).length, path).toBeGreaterThan(1000)
  for (const font of ['pixel', 'retro', 'google-sans', 'space-grotesk', 'outfit', 'lexend', 'orbitron', 'mono', 'caveat'] as const) expect(css).toContain(`font-family: ${FONTS[font].family.split(',')[0]};`)
})

it('follows the device only when asked to', () => {
  expect(lookOf({ ...DEFAULTS, theme: 'system' }, true).scheme).toBe('light')
  expect(lookOf({ ...DEFAULTS, theme: 'system' }, false).scheme).toBe('dark')
  expect(lookOf(DEFAULTS, true).scheme).toBe('dark')
})

it('gives Bahnschrift its widths and an open font with the same width behind it', () => {
  const vars = (part: Partial<Preferences>) => lookOf({ ...DEFAULTS, ...part }, false).vars
  expect(vars({ bodyFont: 'bahnschrift', fontWidth: 'condensed' })).toMatchObject({ '--font-width': '75%', '--heading-width': '75%', '--font': expect.stringMatching(/^'Bahnschrift Variable', 'Bahnschrift', 'Sofia Sans Condensed Variable'/) as string })
  expect(vars({ headingFont: 'bahnschrift', fontWidth: 'semi' })).toMatchObject({ '--font-width': '100%', '--heading-width': '87.5%' })
  expect(vars({ bodyFont: 'inter', fontWidth: 'condensed' })['--font-width']).toBe('100%')
  expect(fontStack('system')).toMatch(/^system-ui/)
})

it('turns every kind of motion off, together or one by one', () => {
  const { vars } = lookOf({ ...DEFAULTS, motion: 'none', background: 'aurora' }, false)
  for (const name of ['--t-hover', '--t-button', '--t-card', '--t-sidebar', '--t-page']) expect(vars[name]).toBe('0s')
  for (const name of ['--page-a', '--page-b', '--card-in', '--loading']) expect(vars[name]).toBe('none')
  expect(vars).toMatchObject({ '--lift': '0px', '--press': '1', '--drifting': 'paused' })
  const some = lookOf({ ...DEFAULTS, motion: 'expressive', motionOff: ['cards', 'hover'] }, false).vars
  expect(some).toMatchObject({ '--card-in': 'none', '--t-hover': '0s', '--lift': '0px', '--page-a': 'page-a', '--loading': 'loading' })
})

it('shows a plain page when effects are off or the picture is missing', () => {
  expect(lookOf({ ...DEFAULTS, background: 'aurora', effects: false }, false).background).toBe('plain')
  expect(lookOf({ ...DEFAULTS, background: 'image' }, false, false).background).toBe('plain')
  expect(lookOf({ ...DEFAULTS, background: 'image' }, false, true).background).toBe('image')
})

it('survives damaged and hostile saved values', () => {
  for (const bad of [null, 5, 'x', [], { theme: 'toString', radius: 1e9, blur: Number.NaN, motionOff: 'all', gradient: ['red', 1, 2], customAccent: 'url(https://x)', image: '../other/secret', pageColor: '#12345' }]) {
    const prefs = parsePreferences(bad)
    expect(prefs).toEqual({ ...DEFAULTS, radius: typeof bad === 'object' && bad !== null && 'radius' in bad ? 28 : DEFAULTS.radius })
  }
  expect(parseThemes([{ name: ' Mine ', look: { theme: 'warm', image: `${'a'.repeat(36)}/background/${'b'.repeat(36)}` } }, { name: '' }, null, 3])).toEqual([{ name: 'Mine', look: { ...DEFAULTS, theme: 'warm' } }])
  expect(samePreferences(parsePreferences(JSON.parse(JSON.stringify(DEFAULTS))), DEFAULTS)).toBe(true)
})

it('stays small enough for the limits in the database', () => {
  const large = { ...DEFAULTS, image: `${'a'.repeat(36)}/background/${'b'.repeat(36)}`, gradient: ['#ffffff', '#ffffff', '#ffffff'], pageColor: '#ffffff', motionOff: ['page', 'hover', 'buttons', 'cards', 'loading', 'sidebar'] }
  expect(JSON.stringify(large).length * 1.5).toBeLessThan(4000)
  expect(JSON.stringify(large).length * 1.5 * 20).toBeLessThan(60_000)
})
