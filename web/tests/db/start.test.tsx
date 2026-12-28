import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { card, closeApps, openApp, PASSWORD } from './app'
import { createTestServer, type TestServer } from './server'

const AMINA = 'amina@example.test'
const RAFI = 'rafi@example.test'
let server: TestServer
let amina: string
/** Requests whose address contains one of these wait until they are let through. */
let held: string[] = []
let release: (() => void)[] = []
let seen: string[] = []

beforeAll(async () => {
  server = await createTestServer()
  amina = await server.addUser(AMINA, PASSWORD, 'Amina')
  await server.addUser(RAFI, PASSWORD, 'Rafi')
  await server.database.insert(amina, 'tasks', { title: 'Send email', due_on: '2026-12-27' })
  await server.database.insert(amina, 'transactions', { type: 'expense', amount: 4321, currency: 'BDT', occurred_on: '2026-12-27', notes: 'Private purchase' })
  const handle = server.handle
  server.handle = async (request) => {
    seen.push(request.url)
    if (held.some((part) => request.url.includes(part))) await new Promise<void>((resolve) => release.push(resolve))
    return handle(request)
  }
}, 30_000)
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 27, 13) })
  held = []
  release = []
  seen = []
})
afterEach(async () => {
  release.forEach((go) => go())
  vi.useRealTimers()
  server.auth.state.offline = false
  await closeApps()
})
const letThrough = () => act(async () => {
  held = []
  release.splice(0).forEach((go) => go())
  await Promise.resolve()
})
const settled = async () => {
  await screen.findByRole('heading', { name: 'Dashboard' })
  await waitFor(() => expect(within(document.querySelector('main') as HTMLElement).queryByRole('status')).toBeNull())
}

it('shows the cards that are ready while the settings are still on their way', async () => {
  held = ['/profiles']
  await openApp(server, '/', AMINA)
  expect(await within(await card('Tasks')).findByText('Send email')).toBeVisible()
  expect(within(await card(/^Money/)).getByRole('status')).toHaveTextContent('Loading')
  expect(within(await card('Today')).getByText('Still loading the other modules')).toBeVisible()
  await letThrough()
  expect(await within(await card(/^Money/)).findByText('Expenses')).toBeVisible()
  await settled()
})

it('asks for the settings and the week of food once, however many parts need them', async () => {
  await openApp(server, '/', AMINA)
  await settled()
  expect(seen.filter((url) => url.includes('/profiles'))).toHaveLength(1)
  expect(seen.filter((url) => url.includes('/daily_nutrition') || url.includes('nutrition'))).toHaveLength(new Set(seen.filter((url) => url.includes('nutrition'))).size)
  expect(new Set(seen).size).toBe(seen.length)
})

it('keeps money, tuition, health and food off the device, and shows remembered tasks at the next visit', async () => {
  const first = await openApp(server, '/', AMINA)
  await settled()
  const kept = Object.keys(localStorage).filter((key) => key.startsWith('lifeora-seen:'))
  expect(kept.map((key) => key.split(':')[2]?.split(' ')[0]).sort()).toEqual(['profile', 'study', 'tasks', 'trackers'])
  expect(JSON.stringify(kept.map((key) => localStorage.getItem(key)))).not.toMatch(/4321|Private purchase/)
  first.unmount()

  held = ['/rest/']
  await openApp(server, '/')
  expect(within(await card('Tasks')).getByText('Send email')).toBeVisible()
  expect(screen.getByRole('status', { name: 'Checking for newer entries' })).toBeInTheDocument()
  expect(within(await card(/^Money/)).queryByText('Expenses')).toBeNull()
  await server.database.insert(amina, 'tasks', { title: 'Newer task', due_on: '2026-12-27' })
  await letThrough()
  expect(await within(await card('Tasks')).findByText('Newer task')).toBeVisible()
  await settled()
})

it('opens at once with an old sign-in, stays signed in without a connection, and loads by itself when it is back', async () => {
  const first = await openApp(server, '/', AMINA)
  await settled()
  first.unmount()
  const key = Object.keys(localStorage).find((name) => name.endsWith('auth-token')) ?? ''
  const session = JSON.parse(localStorage.getItem(key) ?? '') as Record<string, unknown>
  localStorage.setItem(key, JSON.stringify({ ...session, expires_at: 1 }))
  localStorage.removeItem(Object.keys(localStorage).find((name) => name.includes(':trackers')) ?? '')
  server.auth.state.offline = true
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  await openApp(server, '/')
  expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeVisible()
  expect(within(await card('Tasks')).getByText('Send email')).toBeVisible()
  expect(within(await card('Trackers')).getByRole('status')).toHaveTextContent('You are offline.')
  await new Promise((resolve) => setTimeout(resolve, 1000))
  expect(screen.queryByRole('heading', { name: 'Sign in' })).toBeNull()
  server.auth.state.offline = false
  online.mockReturnValue(true)
  act(() => void window.dispatchEvent(new Event('online')))
  expect(await within(await card('Trackers')).findByText(/Create a tracker/, {}, { timeout: 12_000 })).toBeVisible()
})

it('goes to the sign-in page when the server has ended the sign-in, and forgets what was remembered', async () => {
  const first = await openApp(server, '/account', AMINA)
  await screen.findByRole('heading', { name: 'Account' })
  first.unmount()
  localStorage.setItem(`lifeora-seen:${amina}:tasks`, '{"version":1}')
  const key = Object.keys(localStorage).find((name) => name.endsWith('auth-token')) ?? ''
  const session = JSON.parse(localStorage.getItem(key) ?? '') as Record<string, unknown>
  localStorage.setItem(key, JSON.stringify({ ...session, expires_at: 1, refresh_token: 'ended' }))
  const { client } = await openApp(server, '/account')
  await client.auth.getSession()
  expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeVisible()
  expect(Object.keys(localStorage).filter((name) => name.startsWith('lifeora-seen:'))).toEqual([])
})

it('leaves nothing for the next person on the same device', async () => {
  const first = await openApp(server, '/', AMINA)
  await settled()
  await act(async () => void (await first.client.auth.signOut({ scope: 'local' })))
  expect(Object.keys(localStorage).filter((name) => name.startsWith('lifeora-seen:'))).toEqual([])
  first.unmount()
  localStorage.setItem(`lifeora-seen:${amina}:tasks`, JSON.stringify({ version: 1, at: Date.now(), data: { due: [{ id: 'x', title: 'Not yours', status: 'todo', due_on: '2026-12-27' }], latest: [] } }))
  await openApp(server, '/', RAFI)
  await settled()
  expect(document.body).not.toHaveTextContent('Not yours')
  expect(localStorage.getItem(`lifeora-seen:${amina}:tasks`)).toBeNull()
  await userEvent.click(document.body)
})
