/* eslint-disable @typescript-eslint/no-non-null-assertion -- a missing row should stop the test right there */
import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import { offlineOf, type Offline } from '../../src/offline/offline'
import { card, closeApps, openApp, PASSWORD, press, visit } from './app'
import { places } from './offline-tools'
import { createTestServer, type TestServer } from './server'

vi.mock('../../src/offline/store', () => import('./offline-tools'))
vi.mock('../../src/offline/start', () => import('./offline-tools'))

const AMINA = 'amina@example.test'
let server: TestServer
let amina = ''
const row = async (text: string) => (await server.database.db.query<Record<string, unknown>>(text)).rows
const net = (on: boolean) => {
  server.auth.state.offline = !on
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(on)
  act(() => void window.dispatchEvent(new Event(on ? 'online' : 'offline')))
}
let offline: Offline
async function open(path: string) {
  localStorage.setItem(`lifeora-offline:${amina}`, 'on')
  const app = await openApp(server, path, AMINA)
  offline = offlineOf(app.client) as Offline
  await act(() => offline.turnOn())
  return app
}

beforeAll(async () => {
  server = await createTestServer()
  amina = await server.addUser(AMINA, PASSWORD, 'Amina')
}, 60_000)
afterEach(async () => {
  net(true)
  offline.dispose()
  await closeApps()
  places.clear()
})

it('opens every page without a connection', async () => {
  await row(`insert into public.tasks (user_id, title) values ('${amina}', 'Buy resistors')`)
  await row(`insert into public.transactions (user_id, type, amount, currency, occurred_on, notes) values ('${amina}', 'expense', 120, 'BDT', current_date, 'Rickshaw')`)
  const { router } = await open('/')
  net(false)
  for (const path of [
    '/',
    '/planner',
    '/planner?view=year',
    '/tasks',
    '/tasks/projects',
    '/study',
    '/study/subjects',
    '/money',
    '/money/transactions',
    '/money/budgets',
    '/money/reports',
    '/fitness',
    '/fitness/photos',
    '/food',
    '/tuition',
    '/trackers',
    '/analytics',
    '/search',
    '/settings',
    '/account',
    '/waiting',
  ]) {
    await visit(router, path)
    await waitFor(() => expect(document.querySelector('main .loading')).toBeNull(), { timeout: 8000 })
    expect(document.querySelector('main .load-error')?.textContent ?? '', path).toBe('')
    expect(document.querySelector('main h1'), path).not.toBeNull()
  }
  await visit(router, '/tasks')
  expect(await screen.findByText('Buy resistors')).toBeInTheDocument()
  await visit(router, '/money/transactions')
  expect(await screen.findByText(/Rickshaw/)).toBeInTheDocument()
  // Everything works, so nothing is announced.
  expect(document.querySelector('.waiting-bar')).toBeNull()
})

it('shows both versions of a changed entry and does what the person decides', async () => {
  await row('delete from public.tasks')
  await row(`insert into public.tasks (user_id, title) values ('${amina}', 'Report')`)
  const { router, client } = await open('/tasks')
  net(false)
  await client.from('tasks').update({ title: 'Report, my version' }).eq('title', 'Report')
  await visit(router, '/settings')
  expect(await screen.findByText('1 change is sent later')).toBeInTheDocument()
  expect(document.querySelector('.waiting-bar')).toBeNull()
  await visit(router, '/account')
  expect(await screen.findByText(/1 change is not in your account yet/)).toBeInTheDocument()
  await row(`update public.tasks set title = 'Report, from the web'`)
  net(true)
  expect(await screen.findByText('1 change needs your decision.')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('link', { name: 'Decide' }))
  const box = await card('You decide')
  expect(box).toHaveTextContent('On this device: Title: Report, my version')
  expect(box).toHaveTextContent('In the account: Title: Report, from the web')
  expect(await row('select title from public.tasks')).toEqual([{ title: 'Report, from the web' }])
  await press(/^Use mine/, box)
  await waitFor(() => expect(screen.queryByText('You decide')).toBeNull())
  expect(await row('select title from public.tasks')).toEqual([{ title: 'Report, my version' }])
})

it('does not wait for a sign-in that ran out, and renews it before sending', async () => {
  await row('delete from public.tasks')
  const { client, router } = await open('/')
  net(false)
  const place = Object.keys(localStorage).find((name) => name.endsWith('-auth-token'))!
  const session = JSON.parse(localStorage.getItem(place)!) as { expires_at: number }
  localStorage.setItem(place, JSON.stringify({ ...session, expires_at: Math.floor(Date.now() / 1000) - 60 }))
  const start = Date.now()
  await client.from('tasks').insert({ title: 'After an hour' })
  await visit(router, '/tasks')
  expect(await screen.findByText('After an hour')).toBeInTheDocument()
  expect(Date.now() - start).toBeLessThan(5000)
  net(true)
  await waitFor(async () => expect(await row('select title from public.tasks')).toEqual([{ title: 'After an hour' }]), { timeout: 8000 })
})

it('can be turned off and on, and deleting all data leaves nothing on the device', async () => {
  await open('/waiting')
  const box = await card('The whole app without a connection')
  expect(await within(box).findByText('Ready. Every page also works without a connection.')).toBeInTheDocument()
  await press('Turn off', box)
  await press('Remove the copy from this device?', await screen.findByRole('dialog'))
  await waitFor(() => expect(places.size).toBe(0))
  await act(() => offline.turnOn())
  expect(places.size).toBeGreaterThan(20)
  await act(() => offline.forgetAll(amina, false))
  expect(places.size).toBe(0)
})

it('plans without a connection and sends the goals later', async () => {
  await row('delete from public.goals')
  const { router } = await open('/planner')
  net(false)
  await press('Add goal', await card('Goals'))
  await userEvent.type(await screen.findByRole('textbox', { name: 'Goal' }), 'Read one paper')
  await press('Save goal', screen.getByRole('dialog'))
  // The database on the device starts with the first request it answers, which takes a moment.
  await userEvent.click(await screen.findByRole('button', { name: 'Done: Read one paper' }, { timeout: 8000 }))
  expect(await screen.findByText('1 of 1 done')).toBeInTheDocument()
  await visit(router, '/')
  await visit(router, '/planner?view=month')
  expect((await within(await card('Weeks')).findAllByText(/1 of 1 goal done/)).length).toBeGreaterThan(0)
  expect(await row('select title from public.goals')).toEqual([])
  net(true)
  await waitFor(async () => expect(await row('select title, status, metric from public.goals')).toEqual([{ title: 'Read one paper', status: 'achieved', metric: 'plan_week' }]), { timeout: 8000 })
})
