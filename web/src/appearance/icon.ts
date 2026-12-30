import { isNative } from '../native'
import { ACCENT_TONES } from './engine'
import type { Preferences } from './preferences'

export type IconColor = keyof typeof ACCENT_TONES
const parts = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255)

/** Degrees on the color wheel, or null for a gray. */
function hueOf(hex: string): number | null {
  const [r = 0, g = 0, b = 0] = parts(hex)
  const high = Math.max(r, g, b)
  const range = high - Math.min(r, g, b)
  if (range < 0.12) return null
  const sixth = high === r ? ((g - b) / range + 6) % 6 : high === g ? (b - r) / range + 2 : (r - g) / range + 4
  return sixth * 60
}

/** The icon for this look. The phone has one for each accent color, so a color of one's own gets the nearest. */
export function iconOf({ accent, customAccent }: Pick<Preferences, 'accent' | 'customAccent'>): IconColor {
  if (accent !== 'custom') return accent
  const hue = hueOf(customAccent)
  if (hue === null) return 'mono'
  const away = (color: IconColor) => {
    const other = hueOf(ACCENT_TONES[color][0])
    if (other === null) return Infinity
    const turn = Math.abs(hue - other)
    return Math.min(turn, 360 - turn)
  }
  return (Object.keys(ACCENT_TONES) as IconColor[]).reduce((best, color) => (away(color) < away(best) ? color : best))
}

interface IconPlugin {
  choose: (options: { color: IconColor }) => Promise<void>
}
let icon: { plugin: IconPlugin } | undefined
/** Tells the Android app which icon to show on the home screen. See IconPlugin.java. */
export async function chooseIcon(color: IconColor) {
  if (!isNative()) return
  const { registerPlugin } = await import('@capacitor/core')
  icon ??= { plugin: registerPlugin<IconPlugin>('Icon') }
  await icon.plugin.choose({ color }).catch(() => undefined)
}
