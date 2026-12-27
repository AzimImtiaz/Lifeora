export type Rgb = [number, number, number]

export const isHex = (value: unknown): value is string => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
const toRgb = (hex: string): Rgb => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) as Rgb
const toHex = (rgb: Rgb) => `#${rgb.map((part) => Math.round(part).toString(16).padStart(2, '0')).join('')}`

/** `share` of the second colour laid over the first. */
export function mix(first: string, second: string, share: number): string {
  const [a, b] = [toRgb(first), toRgb(second)]
  return toHex(a.map((part, index) => part + ((b[index] ?? 0) - part) * share) as Rgb)
}

export function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = toRgb(hex).map((part) => {
    const value = part / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** WCAG contrast, from 1 to 21. */
export function contrast(first: string, second: string): number {
  const [low = 0, high = 0] = [luminance(first), luminance(second)].sort((a, b) => a - b)
  return (high + 0.05) / (low + 0.05)
}
export const worstContrast = (color: string, backgrounds: string[]) => Math.min(...backgrounds.map((background) => contrast(color, background)))
/** Black or white, whichever is easier to read on all of these. */
export const extremeFor = (backgrounds: string[]) => (worstContrast('#ffffff', backgrounds) >= worstContrast('#000000', backgrounds) ? '#ffffff' : '#000000')

/** The colour itself when it can be read on all backgrounds, otherwise the nearest lighter or darker one that can. */
export function readable(color: string, backgrounds: string[], minimum: number): string {
  const target = extremeFor(backgrounds)
  for (let share = 0; share < 1; share += 0.04) {
    const candidate = mix(color, target, share)
    if (worstContrast(candidate, backgrounds) >= minimum) return candidate
  }
  return target
}
