import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { card, closeApps, dialog, openApp, press, submit, PASSWORD } from './app'
import { createTestServer, type TestServer } from './server'

const AMINA = 'amina@example.test'
let server: TestServer
let amina: string

beforeAll(async () => {
  server = await createTestServer()
  amina = await server.addUser(AMINA, PASSWORD, 'Amina')
}, 30_000)
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 30, 9) })
  window.matchMedia = ((query: string) => ({ matches: query.includes('600px'), media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia
  await server.database.db.exec('delete from public.tasks; delete from public.transactions; delete from public.students')
})
afterEach(async () => {
  vi.useRealTimers()
  await closeApps()
})
const add = (table: string, values: Record<string, unknown>) => server.database.insert(amina, table, values)
const rows = async (sql: string) => (await server.database.db.query<Record<string, unknown>>(sql)).rows

it('keeps filters and the buttons of a line closed on a phone, and they still work', async () => {
  await add('tasks', { title: 'Buy wire', priority: 'high' })
  await add('tasks', { title: 'Read notes', priority: 'low' })
  await openApp(server, '/tasks', AMINA)
  const filters = (await screen.findByText('Search and filter')).closest('details')
  expect(filters).not.toHaveAttribute('open')
  await userEvent.click(screen.getByText('Search and filter'))
  await userEvent.selectOptions(screen.getByLabelText('Priority'), 'High')
  expect(screen.getByText('Search and filter, 1 in use')).toBeVisible()
  expect(screen.queryByText('Read notes')).toBeNull()

  expect(screen.queryByRole('button', { name: 'Delete task: Buy wire' })).toBeNull()
  await press('More for Buy wire')
  expect(screen.getByRole('button', { name: 'More for Buy wire' })).toHaveAttribute('aria-expanded', 'true')
  await press('Delete task: Buy wire')
  await submit('Delete task', {}, 'Delete task')
  await waitFor(async () => expect(await rows('select title from public.tasks')).toEqual([{ title: 'Read notes' }]))
})

it('starts what is added most from the dashboard, once', async () => {
  await add('students', { name: 'Nadia' })
  const { router } = await openApp(server, '/', AMINA)
  const quick = within(await screen.findByRole('navigation', { name: 'Quick actions' }))
  expect(await quick.findByRole('link', { name: 'Tick classes' })).toHaveAttribute('href', '/tuition/attendance')
  await userEvent.click(quick.getByRole('link', { name: 'Add task' }))
  await submit('Add task', { Title: 'Call home' }, 'Save task')
  await waitFor(async () => expect(await rows('select title from public.tasks')).toEqual([{ title: 'Call home' }]))
  // The address no longer asks, so coming back does not open it again.
  expect(router.state.location.search).toBe('')
  await router.navigate('/money?add=1')
  expect(await dialog('Add entry')).toBeVisible()
  await waitFor(() => expect(router.state.location.search).toBe(''))
})

it('shows five lines of today at first, and folds the cards after the third section', async () => {
  for (let n = 1; n <= 8; n++) await add('tasks', { title: `Job ${n}`, due_on: '2026-12-30' })
  await openApp(server, '/', AMINA)
  const today = await card('Today')
  await userEvent.click(await within(today).findByRole('button', { name: 'Show all 8' }))
  expect(within(today).getAllByRole('listitem')).toHaveLength(8)
  const open = (name: string) => screen.getByRole('region', { name }).querySelector('details')?.open
  expect([open('Study'), open('Tasks'), open('Tuition'), open('Last 7 days')]).toEqual([undefined, undefined, false, false])
})

it('folds the days of this week that are over', async () => {
  await add('tasks', { title: 'Late job', due_on: '2026-12-28' })
  await openApp(server, '/planner', AMINA)
  const monday = await card('Monday 28 December')
  expect(monday.querySelector('details')).not.toHaveAttribute('open')
  expect(within(monday).getByText('0 of 1 done')).toBeVisible()
  expect((await card('Wednesday 30 December')).querySelector('details')).toBeNull()
})
