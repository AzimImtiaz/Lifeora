import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { readKept, writeKept } from '../../src/islamic/tasbih'
import { saveTimeSettings } from '../../src/islamic/times'
import { showSection } from '../../src/sections'
import { card, closeApps, openApp, press, submit, PASSWORD, visit } from './app'
import { createTestServer, type TestServer } from './server'

const AMINA = 'amina@example.test'
const TODAY = '2026-12-31'
let server: TestServer
let amina: string

beforeAll(async () => {
  server = await createTestServer()
  amina = await server.addUser(AMINA, PASSWORD, 'Amina')
}, 30_000)
beforeEach(async () => {
  // A Thursday, in the time of Asr.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 31, 16) })
  await server.database.db.exec('delete from public.prayers; delete from public.tasbih_counts; delete from public.amal; delete from public.quran_readings; delete from public.fasts; delete from public.prayer_amal')
  showSection('islamic', true)
})
afterEach(async () => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  await closeApps()
})
const add = (table: string, values: Record<string, unknown>) => server.database.insert(amina, table, values)
const rows = async (sql: string) => (await server.database.db.query<Record<string, unknown>>(sql)).rows
const marks = () => rows('select prayed_on::text as day, prayer, how from public.prayers order by prayed_on, prayer')

it('marks each prayer with one tap, changes it and takes it back', async () => {
  await openApp(server, '/islamic', AMINA)
  await press('Fajr: Jamaat')
  await press('Dhuhr: Alone')
  await press('Asr: Qaza')
  await waitFor(async () => expect(await marks()).toEqual([{ day: TODAY, prayer: 'asr', how: 'qaza' }, { day: TODAY, prayer: 'dhuhr', how: 'alone' }, { day: TODAY, prayer: 'fajr', how: 'jamaat' }]))
  expect(await screen.findByText('3 of 5')).toBeVisible()
  await press('Asr: Alone')
  await press('Dhuhr: Alone')
  await press('Witr')
  await waitFor(async () => expect(await marks()).toEqual([{ day: TODAY, prayer: 'asr', how: 'alone' }, { day: TODAY, prayer: 'fajr', how: 'jamaat' }, { day: TODAY, prayer: 'witr', how: 'alone' }]))
  // An extra prayer is not one of the five.
  expect(await screen.findByText('2 of 5')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Dhuhr: Alone' })).toHaveAttribute('aria-pressed', 'false')
})

it('fills in an earlier day, and calls the midday prayer of a Friday by its name', async () => {
  await openApp(server, '/islamic', AMINA)
  await press('Friday 25 December')
  await press("Jumu'ah: Jamaat")
  await waitFor(async () => expect(await marks()).toEqual([{ day: '2026-12-25', prayer: 'dhuhr', how: 'jamaat' }]))
  await waitFor(() => expect(screen.getByRole('button', { name: 'Friday 25 December, has entries' })).toBeVisible())
})

it('marks Isha after midnight on the day it belongs to', async () => {
  vi.setSystemTime(new Date(2026, 11, 31, 1))
  await openApp(server, '/', AMINA)
  await press('Isha: Alone', await card('Prayers of last night'))
  await waitFor(async () => expect(await marks()).toEqual([{ day: '2026-12-30', prayer: 'isha', how: 'alone' }]))
})

it('puts a mark back and says so when it could not be saved', async () => {
  await openApp(server, '/islamic', AMINA)
  await screen.findByRole('button', { name: 'Fajr: Jamaat' })
  const handle = server.handle.bind(server)
  vi.spyOn(server, 'handle').mockImplementation((request) => (request.method === 'POST' ? Promise.resolve(Response.json({ message: 'broken' }, { status: 500 })) : handle(request)))
  await press('Fajr: Jamaat')
  expect(await screen.findByRole('alert')).toHaveTextContent('That did not work')
  expect(screen.getByRole('button', { name: 'Fajr: Jamaat' })).toHaveAttribute('aria-pressed', 'false')
})

it('asks for a place once, and then shows the times', async () => {
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ timeZone: 'Europe/London' } as Intl.ResolvedDateTimeFormatOptions)
  await openApp(server, '/islamic', AMINA)
  await press('Choose your place')
  await submit('Prayer time settings', { 'Your place': 'Sylhet' }, 'Save')
  expect(await screen.findByRole('heading', { name: '21 Rajab 1448' })).toBeVisible()
  await press('Prayer time settings, Sylhet')
  await submit('Prayer time settings', { 'Islamic date': 'As in Makkah' }, 'Save')
  expect(await screen.findByRole('heading', { name: '22 Rajab 1448' })).toBeVisible()
  expect(localStorage.getItem('lifeora-prayer-times')).toBe('{"place":"Sylhet","method":"karachi","asr":"hanafi","hijri":0}')
})

it('counts tasbih, starts a new round, takes one back and keeps the total of the day', async () => {
  await add('tasbih_counts', { counted_on: TODAY, dhikr: 'Subhanallah', amount: 31 })
  const { router } = await openApp(server, '/islamic/tasbih', AMINA)
  const count = await screen.findByRole('button', { name: 'Count Subhanallah' })
  expect(count).toHaveTextContent('31of 33')
  await userEvent.click(count)
  await userEvent.click(count)
  expect(count).toHaveTextContent('33of 33')
  await userEvent.click(count)
  await userEvent.click(count)
  expect(count).toHaveTextContent('2of 33')
  await press('Take one back')
  expect(screen.getByText('Today 34, 1 × 33 done')).toBeVisible()
  await waitFor(async () => expect(await rows('select dhikr, amount from public.tasbih_counts')).toEqual([{ dhikr: 'Subhanallah', amount: 34 }]), { timeout: 4000 })
  await waitFor(() => expect(readKept(amina)).toEqual({}))
  // Leaving the page saves at once.
  await press('Add your own')
  await submit('Add your own dhikr', { Dhikr: 'Ya Rahman' }, 'Count this')
  await userEvent.click(await screen.findByRole('button', { name: 'Count Ya Rahman' }))
  await visit(router, '/islamic/duas')
  await waitFor(async () => expect(await rows("select amount from public.tasbih_counts where dhikr = 'Ya Rahman'")).toEqual([{ amount: 1 }]))
  await visit(router, '/islamic/tasbih')
  expect(within(await screen.findByLabelText('Dhikr')).getByRole('option', { name: 'Ya Rahman' })).toBeInTheDocument()
})

it('sends a count that an earlier visit could not, on its own day', async () => {
  writeKept(amina, { '2026-12-30|Durood': 70 })
  await openApp(server, '/islamic/tasbih', AMINA)
  await waitFor(async () => expect(await rows('select counted_on::text as day, dhikr, amount from public.tasbih_counts')).toEqual([{ day: '2026-12-30', dhikr: 'Durood', amount: 70 }]))
  await waitFor(() => expect(readKept(amina)).toEqual({}))
})

it('shows the duas in groups with their source, and leads to the counter', async () => {
  const { router } = await openApp(server, '/islamic/duas', AMINA)
  const list = within(await card('After prayer'))
  expect(list.getByText('Ayat al-Kursi')).toBeVisible()
  expect(list.getByText('Sunan Abi Dawud 1522')).toBeInTheDocument()
  await press('Every day')
  expect(within(await card('Every day')).getByText('Leaving home')).toBeVisible()
  await press('After prayer')
  await userEvent.click(within(await card('After prayer')).getAllByRole('link', { name: 'Count this', hidden: true })[1] as HTMLElement)
  await waitFor(() => expect(router.state.location.pathname + router.state.location.search).toBe('/islamic/tasbih?dhikr=Subhanallah'))
})

it('keeps a list of daily amal, with Quran and fasting', async () => {
  await openApp(server, '/islamic/amal', AMINA)
  await userEvent.click(await screen.findByRole('checkbox', { name: 'Durood' }))
  await press('Start my list')
  await press('Morning duas')
  await waitFor(async () => expect(await rows('select a.name, l.done_on::text as day from public.amal_logs l join public.amal a on a.id = l.amal_id')).toEqual([{ name: 'Morning duas', day: TODAY }]))
  expect(await screen.findByText('1 of 5')).toBeVisible()

  await press('Change the list')
  await userEvent.type(screen.getByLabelText('Add to the list'), 'Visit parents')
  await press('Add')
  await press('Remove Evening duas')
  await press('Remove from the list')
  await waitFor(async () => expect((await rows('select name from public.amal order by position')).map((row) => row.name)).toEqual(['Morning duas', 'Read Quran', 'Istighfar 100 times', 'Durood', 'Visit parents']))
  await press('Done')

  const quran = await card('Quran')
  await press('Save reading', quran)
  expect(await within(quran).findByText('Enter how many pages you read.')).toBeVisible()
  await userEvent.type(within(quran).getByLabelText('Pages read'), '2.5')
  await userEvent.selectOptions(within(quran).getByLabelText('Stopped at surah'), '112. Al-Ikhlas')
  await userEvent.type(within(quran).getByLabelText('Verse'), '9')
  await press('Save reading', quran)
  expect(await within(quran).findByText('This surah has 4 verses.')).toBeVisible()
  await userEvent.clear(within(quran).getByLabelText('Verse'))
  await userEvent.type(within(quran).getByLabelText('Verse'), '3')
  await press('Save reading', quran)
  expect(await screen.findByText('You stopped at Surah Al-Ikhlas, verse 3.')).toBeVisible()

  await press('Nafl', await card('Fasting'))
  await waitFor(async () => expect(await rows('select fasted_on::text as day, kind from public.fasts')).toEqual([{ day: TODAY, kind: 'nafl' }]))
  await waitFor(() => expect(screen.getByRole('button', { name: 'Nafl' })).toHaveAttribute('aria-pressed', 'true'))
  await press('Nafl', await card('Fasting'))
  await waitFor(async () => expect(await rows('select 1 from public.fasts')).toEqual([]))
})

it('ticks what was read after each prayer, for the prayer whose time it is', async () => {
  saveTimeSettings({ place: 'Dhaka', method: 'karachi', asr: 'hanafi', hijri: -1 })
  const saved = () => rows('select done_on::text as day, prayer, done from public.prayer_amal order by done_on, prayer')
  await openApp(server, '/islamic/amal', AMINA)
  await press('After prayer')
  expect(within(await card('After Asr')).getByText('0 of 44')).toBeVisible()
  // Quick taps are all kept.
  await press('দরুদ শরিফ')
  await press('আয়াতুল কুরসি')
  await press('সূরা ফাতিহা')
  await press('দরুদ শরিফ')
  expect(screen.getByText('2 of 44')).toBeVisible()
  await waitFor(async () => expect(await saved()).toEqual([{ day: TODAY, prayer: 'asr', done: ['a7', 'a9'] }]))
  // Each prayer has its own ticks, and those of another one are still there on return.
  await press('Fajr')
  expect(within(await card('After Fajr')).getByText('0 of 44')).toBeVisible()
  await press('Asr')
  expect(screen.getByRole('button', { name: 'আয়াতুল কুরসি' })).toHaveAttribute('aria-pressed', 'true')
  await press('আয়াতুল কুরসি')
  await press('সূরা ফাতিহা')
  await waitFor(async () => expect(await saved()).toEqual([]))
  // A Friday has five more after Jumu'ah.
  await press('Friday 25 December')
  await press("Jumu'ah")
  expect(within(await card("After Jumu'ah")).getByText('0 of 49')).toBeVisible()
  await press('সূরা কাহাফের প্রথম ১০ আয়াত')
  await waitFor(async () => expect(await saved()).toEqual([{ day: '2026-12-25', prayer: 'dhuhr', done: ['f5'] }]))
})

it('takes a tick back and says so when it could not be saved', async () => {
  await openApp(server, '/islamic/amal?list=prayer', AMINA)
  await screen.findByRole('button', { name: 'দরুদ শরিফ' })
  const handle = server.handle.bind(server)
  vi.spyOn(server, 'handle').mockImplementation((request) => (request.method === 'POST' ? Promise.resolve(Response.json({ message: 'broken' }, { status: 500 })) : handle(request)))
  await press('দরুদ শরিফ')
  expect(await screen.findByRole('alert')).toHaveTextContent('That did not work')
  expect(screen.getByRole('button', { name: 'দরুদ শরিফ' })).toHaveAttribute('aria-pressed', 'false')
})

it('reports what was marked, and does not count the day that is still running as missed', async () => {
  for (const prayer of ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha']) await add('prayers', { prayed_on: '2026-12-29', prayer, how: 'jamaat' })
  for (const prayer of ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha', 'witr']) await add('prayers', { prayed_on: '2026-12-30', prayer, how: prayer === 'fajr' ? 'qaza' : 'alone' })
  await add('prayers', { prayed_on: TODAY, prayer: 'fajr', how: 'jamaat' })
  await add('quran_readings', { read_on: TODAY, pages: 4 })
  await add('prayer_amal', { done_on: TODAY, prayer: 'fajr', done: ['a1', 'a2', 'a3'] })
  await openApp(server, '/islamic/report', AMINA)
  const five = await card('Five prayers')
  const figure = (box: HTMLElement, name: string) => within(box).getByText(name).nextSibling?.textContent
  expect(['In jamaat', 'Alone', 'Qaza', 'Not marked'].map((name) => figure(five, name))).toEqual(['6', '4', '1', '0'])
  expect(within(five).getByText('2 full days in a row')).toBeVisible()
  expect(within(five).getByRole('meter', { name: 'Fajr' })).toHaveAttribute('aria-valuetext', '3 of 3, 2 in jamaat')
  expect(within(five).getByRole('meter', { name: 'Asr' })).toHaveAttribute('aria-valuetext', '2 of 2, 1 in jamaat')
  const rest = await card('Everything else')
  expect([figure(rest, 'Extra prayers'), figure(rest, 'Quran pages'), figure(rest, 'Amal after prayer')]).toEqual(['1', '4', '3'])
  await server.database.db.exec("delete from public.prayers where prayed_on = '2026-12-30' and prayer in ('asr', 'isha')")
  await press('Month')
  await waitFor(async () => expect(figure(await card('Five prayers'), 'Not marked')).toBe('2'))
})

it('is on the dashboard only when it is turned on', async () => {
  saveTimeSettings({ place: 'Dhaka', method: 'karachi', asr: 'hanafi', hijri: -1 })
  const { router } = await openApp(server, '/', AMINA)
  await press('Maghrib: Jamaat', await card('Prayers'))
  await waitFor(async () => expect(await marks()).toEqual([{ day: TODAY, prayer: 'maghrib', how: 'jamaat' }]))
  await visit(router, '/settings')
  const handle = vi.spyOn(server, 'handle')
  await userEvent.click(await screen.findByRole('checkbox', { name: /^Islamic/ }))
  await visit(router, '/')
  await screen.findByRole('heading', { name: 'Tasks' })
  expect(screen.queryByRole('heading', { name: /Prayers/ })).not.toBeInTheDocument()
  expect(within(screen.getByRole('navigation', { name: 'Main' })).queryByRole('link', { name: 'Islamic' })).not.toBeInTheDocument()
  expect(handle.mock.calls.some(([request]) => request.url.includes('prayers'))).toBe(false)
})
