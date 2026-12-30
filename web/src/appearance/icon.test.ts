import { existsSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { ACCENT_TONES } from './engine'
import { iconOf } from './icon'

const own = (customAccent: string) => iconOf({ accent: 'custom', customAccent })

it('takes the accent color, or the nearest one to a color of one’s own', () => {
  for (const accent of Object.keys(ACCENT_TONES) as (keyof typeof ACCENT_TONES)[]) {
    expect(iconOf({ accent, customAccent: '#ff0000' })).toBe(accent)
    expect(own(ACCENT_TONES[accent][0])).toBe(accent)
  }
  expect([own('#ff66aa'), own('#1133ff'), own('#ffaa00'), own('#22cc55'), own('#808080')]).toEqual(['rose', 'blue', 'orange', 'emerald', 'mono'])
})

it('has an icon in the Android app for every color', () => {
  const manifest = readFileSync('android/app/src/main/AndroidManifest.xml', 'utf8')
  const plugin = readFileSync('android/app/src/main/java/com/lifeora/app/IconPlugin.java', 'utf8')
  const styles = readFileSync('android/app/src/main/res/values/styles.xml', 'utf8')
  for (const [color, [tone]] of Object.entries(ACCENT_TONES)) {
    const alias = new RegExp(`"${color}", "(\\w+)"`).exec(plugin)?.[1]
    expect(manifest, color).toContain(`android:name=".${alias}"`)
    if (color === 'emerald') continue
    expect(manifest).toContain(`"@mipmap/ic_launcher_${color}"`)
    expect(existsSync(`android/app/src/main/res/mipmap-anydpi-v26/ic_launcher_${color}.xml`)).toBe(true)
    const name = color.charAt(0).toUpperCase() + color.slice(1)
    expect(plugin).toContain(`"${color}", R.style.AppTheme_NoActionBarLaunch_${name}`)
    expect(styles).toMatch(new RegExp(`NoActionBarLaunch\\.${name}">\\s*<item name="windowSplashScreenAnimatedIcon">@drawable/ic_mark_${color}<`))
    expect(readFileSync(`android/app/src/main/res/drawable/ic_mark_${color}.xml`, 'utf8')).toContain(tone)
  }
  // Without exactly one that is on, the app would have no icon or two.
  expect(manifest.match(/android:enabled="true"/g)).toHaveLength(1)
})
