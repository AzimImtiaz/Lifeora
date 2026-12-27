// @vitest-environment node
import { globSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, it } from 'vitest'

it('keeps emojis out of the new interface', () => {
  const root = resolve(import.meta.dirname, '..')
  const files = ['index.html', ...globSync(['src/**/*.{ts,tsx,css}', 'public/*.{svg,webmanifest}'], { cwd: root })]
  expect(files.length).toBeGreaterThan(10)
  expect(files.filter((file) => /\p{Extended_Pictographic}/u.test(readFileSync(resolve(root, file), 'utf8')))).toEqual([])
})
