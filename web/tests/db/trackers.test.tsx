import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { card, closeApps, dialog, openApp, press, submit, PASSWORD } from './app'
import { createTestServer, type TestServer } from './server'

const AMINA = 'amina@example.test'
let server: TestServer
let amina: string
let rafi: string
let saved: Blob[]
beforeAll(async () => {
  server = await createTestServer()
  amina = await server.addUser(AMINA, PASSWORD, 'Amina')
  rafi = await server.addUser('rafi@example.test', PASSWORD, 'Rafi')
}, 30_000)
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 27, 9) })
  await server.database.db.exec('delete from public.goals; delete from public.trackers; delete from public.tracker_categories')
  saved = []
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: (blob: Blob) => (saved.push(blob), 'blob:x'), revokeObjectURL: () => undefined }))
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
})
afterEach(async () => {
  vi.useRealTimers()
  await closeApps()
})
const add = (table: string, values: Record<string, unknown>, user = amina) => server.database.insert(user, table, values)
const rows = async (sql: string) => (await server.database.db.query<Record<string, unknown>>(sql)).rows
/** A tracker with some history. */
async function reading() {
  const tracker = await add('trackers', { name: 'Reading' })
  const pages = await add('tracker_fields', { tracker_id: tracker, label: 'Pages', type: 'number', required: true, position: 0 })
  const book = await add('tracker_fields', { tracker_id: tracker, label: 'Book', type: 'text', position: 1 })
  for (const [recorded_on, count, title] of [['2026-12-27', 30, 'Dune'], ['2026-12-20', 12, 'Emma'], ['2026-11-02', 50, 'Dune']] as const) await add('tracker_records', { tracker_id: tracker, recorded_on, data: { [pages]: count, [book]: title } })
  return { tracker, pages, book }
}

it('builds a tracker with every kind of field and records an entry', async () => {
  const { router } = await openApp(server, '/trackers', AMINA)
  await press('New tracker')
  const box = await dialog('New tracker')
  await press('Create tracker', box)
  expect(within(box).getAllByText('Enter a name.')).toHaveLength(2)
  await userEvent.type(within(box).getByLabelText('Name'), 'Car')
  await userEvent.type(within(box).getByLabelText('Category (optional)'), 'Home')
  const types = ['number', 'currency', 'checkbox', 'dropdown', 'text', 'long_text', 'date', 'time']
  for (const [index, type] of types.entries()) {
    if (index) await press('Add another field', box)
    const field = within(within(box).getByRole('group', { name: `Field ${index + 1}` }))
    await userEvent.type(field.getByLabelText('Field name'), `My ${type}`)
    await userEvent.selectOptions(field.getByLabelText('Type'), type)
    if (type === 'number') await userEvent.type(field.getByLabelText('Unit (optional)'), 'km')
  }
  await press('Create tracker', box)
  expect(within(box).getByText('Enter at least one choice.')).toBeVisible()
  await userEvent.type(within(box).getByLabelText('Choices, one on each line'), 'Fuel{Enter}Repair{Enter}Fuel')
  await press('Create tracker', box)
  await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/trackers\/[0-9a-f-]{36}$/))
  await screen.findByRole('heading', { level: 1, name: 'Car' })
  await press('Add record')
  await submit('Add record', { 'My number (km) (optional)': '12,5', 'My currency (optional)': '1500.50', 'My checkbox': 'yes', 'My dropdown (optional)': 'Repair', 'My text (optional)': '<b>Oil</b>', 'My long_text (optional)': 'Two\nlines', 'My date (optional)': '2027-01-05', 'My time (optional)': '08:30' }, 'Save record')
  const row = (await screen.findByRole('rowheader', { name: /27 Dec/ })).closest('tr')
  for (const text of ['12.5 km', /1,500\.5/, 'Yes', 'Repair', '<b>Oil</b>', '08:30']) expect(within(row as HTMLElement).getByText(text)).toBeVisible()
  expect(await rows('select options from public.tracker_fields where type = \'dropdown\'')).toEqual([{ options: ['Fuel', 'Repair'] }])
  expect(await rows('select name::text from public.tracker_categories')).toEqual([{ name: 'Home' }])
}, 60_000)

it('edits, searches, sorts, exports and deletes records', async () => {
  const { tracker } = await reading()
  await openApp(server, `/trackers/${tracker}`, AMINA)
  const days = () => screen.getAllByRole('rowheader').map((cell) => cell.textContent)
  await screen.findByText('Emma')
  expect(days()).toEqual(['27 Dec 2026', '20 Dec 2026', '2 Nov 2026'])
  await userEvent.selectOptions(screen.getByLabelText('Sort by'), 'oldest')
  expect(days()[0]).toBe('2 Nov 2026')
  await userEvent.type(screen.getByLabelText('Search'), 'dune')
  expect(days()).toHaveLength(2)
  await userEvent.type(screen.getByLabelText('From'), '2026-12-01')
  expect(days()).toEqual(['27 Dec 2026'])
  await press('Export CSV')
  expect(await saved[0]?.text()).toContain('"2026-12-27","30","Dune"')
  await userEvent.clear(screen.getByLabelText('Search'))
  await press('Edit record of 27 Dec 2026')
  await submit('Edit record', { Pages: '', 'Book (optional)': 'Ulysses' }, 'Save record').catch(() => undefined)
  expect(screen.getByText('Pages is required.')).toBeVisible()
  await submit('Edit record', { Pages: '31', 'Book (optional)': 'Ulysses' }, 'Save record')
  await screen.findByText('Ulysses')
  await press('Delete record of 20 Dec 2026')
  await press('Delete record', await dialog('Delete record'))
  await waitFor(() => expect(screen.queryByText('Emma')).not.toBeInTheDocument())
  expect(await rows('select count(*)::int as n from public.tracker_records')).toEqual([{ n: 2 }])
}, 60_000)

it('shows analytics and goals from the records', async () => {
  const { tracker } = await reading()
  await openApp(server, `/trackers/${tracker}`, AMINA)
  await press('Analytics')
  const pages = await card('Pages')
  const figure = (label: string) => within(pages).getByText(label, { selector: 'dt' }).nextSibling?.textContent
  expect([figure('Total'), figure('Average'), figure('Lowest'), figure('Highest')]).toEqual(['42', '21', '12', '30'])
  await press('Goals')
  await press('Add goal')
  await submit('Add goal', { Name: 'Read a lot', Target: '40', Period: 'monthly' }, 'Save goal')
  expect(within(await card('Read a lot')).getByRole('meter')).toHaveAttribute('aria-valuetext', '42 of 40')
  await press('Edit goal: Read a lot')
  await submit('Edit goal', { 'What counts': 'records', Target: '4', Period: 'once' }, 'Save goal')
  await waitFor(async () => expect(within(await card('Read a lot')).getByRole('meter')).toHaveAttribute('aria-valuetext', '1 record of 4 records'))
  await press('Delete goal: Read a lot')
  await press('Delete goal', await dialog('Delete goal'))
  await screen.findByText(/No goals yet/)
}, 60_000)

it('changes fields without losing old values, and archives and deletes the tracker', async () => {
  const { tracker, pages } = await reading()
  const { router } = await openApp(server, `/trackers/${tracker}`, AMINA)
  await press('Fields')
  await press('Move Book up')
  await waitFor(async () => expect(await rows('select label::text from public.tracker_fields order by position')).toEqual([{ label: 'Book' }, { label: 'Pages' }]))
  await press('Archive field: Pages')
  await press('Archive field', await dialog('Archive field'))
  await card('Archived fields')
  await press('Records')
  await press('Edit record of 20 Dec 2026')
  expect(within(await dialog('Edit record')).queryByLabelText('Pages')).not.toBeInTheDocument()
  await submit('Edit record', { 'Book (optional)': 'Persuasion' }, 'Save record')
  await screen.findByText('Persuasion')
  expect(await rows(`select data ->> '${pages}' as pages from public.tracker_records where recorded_on = '2026-12-20'`)).toEqual([{ pages: '12' }])
  await press('Archive')
  await press('Archive tracker', await dialog('Archive tracker'))
  await screen.findByText(/Archived$/)
  expect(screen.queryByRole('button', { name: 'Add record' })).not.toBeInTheDocument()
  await press('Delete tracker')
  await press('Delete tracker', await dialog('Delete tracker'))
  await waitFor(() => expect(router.state.location.pathname).toBe('/trackers'))
  expect(await rows('select 1 from public.tracker_records')).toEqual([])
}, 60_000)

it('lists, filters and sorts trackers, and never opens those of another person', async () => {
  const { tracker } = await reading()
  const books = await add('tracker_categories', { name: 'Body' })
  const sleep = await add('trackers', { name: 'Sleep', category_id: books, frequency: 'weekly' })
  await add('tracker_records', { tracker_id: sleep, recorded_on: '2026-12-10', data: {} })
  const secret = await add('trackers', { name: 'Secret' }, rafi)
  const { router } = await openApp(server, '/trackers', AMINA)
  await screen.findByRole('heading', { name: 'Sleep' })
  const names = () => screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)
  expect(names()).toEqual(['Sleep', 'Reading'])
  expect(screen.getByText('Due since 17 Dec 2026')).toBeVisible()
  await userEvent.selectOptions(screen.getByLabelText('Sort by'), 'records')
  expect(names()).toEqual(['Reading', 'Sleep'])
  await userEvent.selectOptions(screen.getByLabelText('Category'), 'Body')
  expect(names()).toEqual(['Sleep'])
  await router.navigate(`/trackers/${secret}`)
  await screen.findByText('This tracker does not exist any more.')
  expect(tracker).toBeTruthy()
})
