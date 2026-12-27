import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { ACCENTS, BACKGROUNDS, BORDERS, BUTTON_SHAPES, DEFAULTS, DENSITIES, FONTS, HEADING_SIZES, HEADING_WEIGHTS, LETTER_SPACINGS, LINE_SPACINGS, MOTIONS, MOTION_PARTS, PAGE_WIDTHS, PRESETS, SHADOWS, SIDEBARS, STYLES, TEXT_SIZES, TEXT_WEIGHTS, THEMES } from '../../src/appearance/preferences'
import { closeApps, openApp, PASSWORD, press, submit, visit } from './app'
import { ALICE, createDatabase } from './database'
import { createTestServer, type TestServer } from './server'

const AMINA = 'amina@example.test'
const RAFI = 'rafi@example.test'
const STUDIO = '/settings/personalization'
let server: TestServer
let amina: string
let rafi: string

beforeAll(async () => {
  server = await createTestServer()
  amina = await server.addUser(AMINA, PASSWORD, 'Amina')
  rafi = await server.addUser(RAFI, PASSWORD, 'Rafi')
}, 30_000)
beforeEach(async () => {
  document.documentElement.removeAttribute('style')
  server.files.clear()
  await server.database.db.exec("update public.profiles set appearance = '{}', saved_themes = '[]'; delete from storage.objects")
})
afterEach(async () => {
  server.auth.state.offline = false
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  await closeApps()
})

const root = (name: string) => document.documentElement.style.getPropertyValue(name)
const preview = async (name: string) => (await screen.findByRole('group', { name: /^Live preview/ })).style.getPropertyValue(name)
const stored = async (user = amina) => (await server.database.db.query<{ appearance: Record<string, unknown>; saved_themes: { name: string }[] }>('select appearance, saved_themes from public.profiles where user_id = $1', [user])).rows[0]
const section = (name: string) => press(name, screen.getByRole('group', { name: 'Section' }))
const choose = (group: string, name: string) => press(name, screen.getByRole('group', { name: group }))
const tile = (name: string) => userEvent.click(screen.getByRole('radio', { name }))
const apply = async () => {
  await press('Apply changes')
  await screen.findByText(/^Applied\./)
}

it('previews first, then applies to the whole app and stores it in the account', async () => {
  const { router } = await openApp(server, STUDIO, AMINA)
  await screen.findByText('Save a look under a name to use it again later.')
  expect(screen.getByRole('button', { name: 'Apply changes' })).toBeDisabled()
  await tile('Warm Neutral')
  await section('Typography')
  await tile('Bahnschrift')
  await choose('Bahnschrift width', 'Condensed')
  expect(await preview('--font')).toMatch(/^'Bahnschrift Variable', 'Bahnschrift', 'Sofia Sans Condensed/)
  expect(await preview('--font-width')).toBe('75%')
  expect(document.documentElement.dataset.theme).toBe('dark')
  expect(root('--font')).toMatch(/Hanken/)
  // A look that is being tried survives a visit to another page.
  await visit(router, '/tasks')
  await visit(router, STUDIO)
  expect(await preview('--font')).toMatch(/Bahnschrift/)

  await apply()
  expect(document.documentElement.dataset.theme).toBe('light')
  expect(root('--font')).toMatch(/^'Bahnschrift Variable'/)
  expect(root('--font-heading')).toMatch(/^'Bahnschrift Variable'/)
  expect((await stored())?.appearance).toMatchObject({ theme: 'warm', bodyFont: 'bahnschrift', fontWidth: 'condensed' })
  await visit(router, '/money')
  expect(root('--font')).toMatch(/^'Bahnschrift Variable'/)
})

it('is there again after signing out and in, on another device, and never for someone else', async () => {
  await openApp(server, STUDIO, AMINA)
  await section('Typography')
  await tile('Bahnschrift')
  await apply()
  await closeApps() // forgets everything in this browser
  document.documentElement.removeAttribute('style')
  const other = await openApp(server, '/', AMINA)
  await waitFor(() => expect(root('--font')).toMatch(/^'Bahnschrift Variable'/))
  await act(async () => void (await other.client.auth.signOut({ scope: 'local' })))
  other.unmount()
  // The next person on the same device starts with the defaults.
  await openApp(server, '/', RAFI)
  await waitFor(() => expect(root('--font')).toMatch(/Hanken/))
  expect((await stored(rafi))?.appearance).toEqual({})
  await expect(server.database.as(rafi, (tx) => tx.query('select 1 from public.profiles where user_id = $1', [amina])).then((result) => result.rows)).resolves.toEqual([])
  expect((await server.database.as(rafi, (tx) => tx.query(`update public.profiles set appearance = '{"theme":"light"}' where user_id = $1`, [amina]))).affectedRows).toBe(0)
})

it('changes the preview with every option of every section', async () => {
  await openApp(server, STUDIO, AMINA)
  const box = await screen.findByRole('group', { name: /^Live preview/ })
  const looks = () => `${box.getAttribute('style') ?? ''} ${box.querySelector('.backdrop')?.className ?? ''}`
  const differ = async (labels: string[], pick: (label: string) => Promise<unknown>, atLeast = labels.length) => {
    const seen = new Set<string>()
    for (const label of labels) {
      await pick(label)
      seen.add(looks())
    }
    expect(seen.size, labels.join()).toBeGreaterThanOrEqual(atLeast)
  }
  const values = (options: object) => Object.values(options).map((option: string | { label: string }) => (typeof option === 'string' ? option : option.label))
  // On a dark device, the device theme equals the dark one. Tile names in two groups are looked up in their own group.
  const inGroup = (group: string) => (label: string) => userEvent.click(within(screen.getByRole('group', { name: group })).getByRole('radio', { name: label }))
  await differ(values(THEMES), inGroup('Colors of the whole app'), 7)
  await differ(Object.keys(PRESETS), inGroup('Complete looks. Your text settings stay as they are.'))
  await tile('LIFEORA Dark')
  await section('Typography')
  await differ(values(FONTS), tile)
  await userEvent.selectOptions(screen.getByLabelText('Heading font'), 'Poppins')
  expect(await preview('--font-heading')).toMatch(/^'Poppins'/)
  for (const [group, options] of [['Heading weight', HEADING_WEIGHTS], ['Heading size', HEADING_SIZES], ['Font size', TEXT_SIZES], ['Font weight', TEXT_WEIGHTS], ['Line spacing', LINE_SPACINGS], ['Letter spacing', LETTER_SPACINGS]] as const) await differ(values(options), (label) => choose(group, label))
  await section('Colors')
  await differ(values(ACCENTS), tile, 7)
  fireEvent.change(screen.getByLabelText('Accent color', { selector: 'input' }), { target: { value: '#102030' } })
  expect(await screen.findByText(/slightly lighter or darker shade/)).toBeVisible()
  await section('Background')
  await differ(values(BACKGROUNDS).filter((label) => label !== 'My image'), tile)
  await tile('Aurora')
  for (const slider of ['Intensity', 'Animation speed']) await differ(['0', '50', '100'], (value) => Promise.resolve(fireEvent.change(screen.getByRole('slider', { name: slider }), { target: { value } })))
  for (const [label, value] of [['Page', '#200020'], ['Color 1', '#ff0000'], ['Color 3', '#00ffff']] as const) await differ(['before', 'after'], (step) => Promise.resolve(step === 'after' && fireEvent.change(screen.getByLabelText(label, { selector: 'input[type=color]' }), { target: { value } })))
  await press('Follow the theme again')
  await userEvent.click(screen.getByRole('checkbox', { name: 'Show background effects' }))
  expect(box.querySelector('.backdrop')).toBeNull()
  await userEvent.click(screen.getByRole('checkbox', { name: 'Show background effects' }))
  await section('Animations')
  await differ(values(MOTIONS), (label) => choose('Amount of motion', label))
  for (const label of values(MOTION_PARTS)) await differ(['on', 'off'], (step) => (step === 'off' ? userEvent.click(screen.getByRole('checkbox', { name: label })) : Promise.resolve()))
  await section('Layout')
  for (const [group, options] of [['Interface density', DENSITIES], ['Page width', PAGE_WIDTHS], ['Sidebar appearance', SIDEBARS]] as const) await differ(values(options), (label) => choose(group, label))
  await section('Components')
  await differ(Object.keys(STYLES), tile)
  for (const [group, options] of [['Button shape', BUTTON_SHAPES], ['Shadows', SHADOWS], ['Card borders', BORDERS]] as const) await differ(values(options), (label) => choose(group, label))
  await tile('Glassmorphism')
  for (const slider of ['Card corner radius', 'Card transparency', 'Glass blur']) await differ(['0', '10', '20'], (value) => Promise.resolve(fireEvent.change(screen.getByRole('slider', { name: slider }), { target: { value } })))
  expect((await stored())?.appearance).toEqual({})
  await apply()
  expect((await stored())?.appearance).toMatchObject({ headingFont: 'poppins', motion: 'expressive', motionOff: Object.keys(MOTION_PARTS), density: 'spacious' })
}, 90_000)

it('saves, reuses and deletes named themes, and resets to the default', async () => {
  await openApp(server, STUDIO, AMINA)
  await tile('Violet Mesh')
  await press('Save custom theme')
  await submit('Save custom theme', { Name: 'Evening' }, 'Save theme')
  expect(await screen.findByText('Evening is in your saved themes.')).toBeVisible()
  expect((await stored())?.saved_themes).toMatchObject([{ name: 'Evening', look: { theme: 'slate', accent: 'purple' } }])
  await press('Discard')
  await press('Preview Evening')
  await apply()
  expect((await stored())?.appearance).toMatchObject({ theme: 'slate', background: 'mesh' })
  expect(document.querySelector('.backdrop.mesh')).not.toBeNull()
  await press('Reset to default')
  await press('Reset to default', await screen.findByRole('dialog', { name: 'Reset to default' }))
  await screen.findByText(/^The default look is back/)
  expect((await stored())?.appearance).toEqual(DEFAULTS)
  expect((await stored())?.saved_themes).toHaveLength(1)
  await press('Delete Evening')
  await press('Delete theme', await screen.findByRole('dialog', { name: 'Delete theme' }))
  await screen.findByText('Save a look under a name to use it again later.')
  expect((await stored())?.saved_themes).toEqual([])
})

it('keeps a look chosen while offline and sends it later', async () => {
  await openApp(server, STUDIO, AMINA)
  await tile('Light')
  server.auth.state.offline = true
  await press('Apply changes')
  expect(await screen.findByRole('alert', {}, { timeout: 15_000 })).toHaveTextContent('used on this device, but could not be saved')
  expect(document.documentElement.dataset.theme).toBe('light')
  expect((await stored())?.appearance).toEqual({})
  server.auth.state.offline = false
  act(() => void window.dispatchEvent(new Event('online')))
  await waitFor(async () => expect((await stored())?.appearance).toMatchObject({ theme: 'light' }))
})

it('picks up a change from another device when the user comes back', async () => {
  await openApp(server, '/', AMINA)
  await screen.findByText('No activity yet.')
  await server.database.db.query(`update public.profiles set appearance = '{"theme":"light","accent":"rose"}' where user_id = $1`, [amina])
  act(() => void window.dispatchEvent(new Event('focus')))
  await waitFor(() => expect(document.documentElement.dataset.theme).toBe('light'))
})

it('stores an own background privately, shows it, and removes the old file', async () => {
  vi.stubGlobal('createImageBitmap', () => Promise.resolve({ width: 4000, height: 2000, close: () => undefined }))
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  const sizes: number[] = []
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (this: HTMLCanvasElement, done) {
    sizes.push(this.width)
    done(new Blob([`picture ${sizes.length}`], { type: 'image/jpeg' }))
  })
  const view = await openApp(server, STUDIO, AMINA)
  await section('Background')
  await userEvent.upload(screen.getByLabelText('Choose an image'), new File(['raw'], 'beach.png', { type: 'image/png' }))
  await screen.findByRole('radio', { name: 'My image' })
  expect(server.files.size).toBe(0)
  await apply()
  expect(sizes).toEqual([1920])
  const [first = ''] = [...server.files.keys()]
  expect(first).toMatch(new RegExp(`^attachments/${amina}/background/`))
  expect((await stored())?.appearance).toMatchObject({ background: 'image', image: first.replace('attachments/', '') })
  expect((await server.database.as(rafi, (tx) => tx.query('select 1 from storage.objects'))).rows).toEqual([])
  view.unmount()
  await closeApps()
  const again = await openApp(server, STUDIO, AMINA)
  await waitFor(() => expect(again.container.querySelector('.backdrop.image img')?.getAttribute('src')).toMatch(/^data:image\/jpeg/))
  await section('Background')
  await userEvent.upload(screen.getByLabelText('Choose another image'), new File(['raw'], 'hill.png', { type: 'image/png' }))
  await screen.findByText(/only in the preview/)
  await apply()
  await waitFor(() => expect(server.files.size).toBe(1))
  expect([...server.files.keys()]).not.toContain(first)
  await press('Remove image')
  await apply()
  await waitFor(() => expect(server.files.size).toBe(0))
  expect((await stored())?.appearance).toMatchObject({ image: null, background: 'plain' })
})

it('works for visitors in their own browser, without an upload', async () => {
  await openApp(server, STUDIO)
  await screen.findByText('Sign in to use your look on all your devices.')
  await tile('AMOLED Black')
  await press('Apply changes')
  expect(await screen.findByText('Applied. Saved in this browser.')).toBeVisible()
  expect(root('--bg')).toBe('#000000')
  const saved = JSON.parse(localStorage.getItem('lifeora-appearance') ?? '{}') as { looks: { dark: { vars: Record<string, string> } } }
  expect(saved.looks.dark.vars['--bg']).toBe('#000000')
  await section('Background')
  expect(screen.queryByLabelText('Choose an image')).not.toBeInTheDocument()
})

it('keeps a theme chosen before the studio existed, and every profile', async () => {
  localStorage.setItem('syntra-theme', 'light')
  await openApp(server, '/', AMINA)
  await screen.findByText('No activity yet.')
  expect(document.documentElement.dataset.theme).toBe('light')
  const { db } = await createDatabase({ '20261227160000_appearance.sql': `update public.profiles set display_name = 'Before' where user_id = '${ALICE}'` })
  expect((await db.query(`select display_name, appearance, saved_themes from public.profiles where user_id = '${ALICE}'`)).rows).toEqual([{ display_name: 'Before', appearance: {}, saved_themes: [] }])
  for (const bad of [`appearance = '[]'`, `appearance = 'null'`, `saved_themes = '{}'`, `appearance = jsonb_build_object('x', (select string_agg(md5(n::text), '') from generate_series(1, 400) n))`, `saved_themes = (select jsonb_agg(n) from generate_series(1, 21) n)`]) await expect(db.query(`update public.profiles set ${bad}`), bad).rejects.toThrow(/check constraint/)
  await db.close()
})
