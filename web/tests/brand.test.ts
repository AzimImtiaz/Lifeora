import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, it } from 'vitest'
import { BRAND, TAGLINE } from '../src/lib/brand'

const web = resolve(import.meta.dirname, '..')
const read = (file: string) => readFileSync(resolve(web, file), 'utf8')
const sources = readdirSync(resolve(web, 'src'), { recursive: true, encoding: 'utf8' })
  .filter((file) => /\.(ts|tsx|css)$/.test(file) && !/\.test\.tsx?$/.test(file))
  .map((file) => `src/${file}`)
/** Never shown. Renaming them would lose what is already saved in a browser. */
const INTERNAL = ['syntra-theme', 'syntra-sidebar', 'syntra-workout-draft', 'syntra-task-notifications', 'syntra-task-notified', 'syntra-tasks-changed', 'syntra-tasks', 'syntra-classic']

it('shows the former name nowhere, and keeps every storage key', () => {
  const found = new Set<string>()
  for (const file of [...sources, 'index.html', 'public/manifest.webmanifest']) {
    for (const [quoted] of read(file).replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/['"`]?syntra[\w-]*['"`]?/gi)) {
      expect(INTERNAL.map((name) => `'${name}'`), `${quoted} in ${file}`).toContain(quoted)
      found.add(quoted.slice(1, -1))
    }
  }
  expect([...found].sort()).toEqual([...INTERNAL].sort())
})

it('uses the name and tagline in the page and the installed app', () => {
  const page = read('index.html')
  expect(page).toContain(`<title>${BRAND}</title>`)
  expect(page).toContain(`<meta name="description" content="${TAGLINE}" />`)
  expect(page).toContain('data-theme="dark"')
  const manifest = JSON.parse(read('public/manifest.webmanifest')) as { name: string; short_name: string; description: string; icons: { src: string; sizes: string; type: string }[] }
  expect(manifest).toMatchObject({ name: BRAND, short_name: BRAND, description: TAGLINE })
  for (const { src, sizes, type } of manifest.icons.filter((icon) => icon.type === 'image/png')) {
    const file = readFileSync(resolve(web, 'public', src.slice(1)))
    expect(`${file.readUInt32BE(16)}x${file.readUInt32BE(20)}`, `${src} ${type}`).toBe(sizes)
  }
})
