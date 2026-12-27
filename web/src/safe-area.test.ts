import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import capacitor from '../capacitor.config'

const styles = ['app', 'appearance'].map((name) => readFileSync(`src/styles/${name}.css`, 'utf8')).join('\n')

it('keeps clear of the phone’s bars with what the browser and the phone report', () => {
  // Without 'css' the page depends on env() alone, which can be 0 when the app has just been opened.
  expect(capacitor.plugins?.SystemBars).toMatchObject({ insetsHandling: 'css' })
  for (const side of ['top', 'right', 'bottom', 'left'])
    expect(styles).toContain(`--safe-${side}: max(env(safe-area-inset-${side}, 0px), var(--safe-area-inset-${side}, 0px));`)
  // Everything else uses these four, so that no place falls back to one measure.
  expect(styles.match(/env\(safe-area/g)).toHaveLength(4)
})
