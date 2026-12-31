import { act, cleanup, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { VERSION, readUpdates } from '../../src/updates/check'
import { card, closeApps, openApp, PASSWORD, press } from './app'
import { createTestServer, type TestServer } from './server'

const phone = vi.hoisted(() => ({ native: true, permission: 'granted', sent: [] as { id: number; body: string }[], asked: 0 }))
vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: {
    checkPermissions: () => Promise.resolve({ display: phone.permission }),
    requestPermissions: () => Promise.resolve({ display: (phone.asked++, phone.permission) }),
    createChannel: () => Promise.resolve(),
    cancel: () => Promise.resolve(),
    schedule: ({ notifications }: { notifications: { id: number; body: string }[] }) => Promise.resolve(void phone.sent.push(...notifications)),
  },
}))
vi.mock('../../src/native', async (load) => ({ ...(await load<object>()), isNative: () => phone.native }))

const EMAIL = 'amina@example.test'
let server: TestServer
/** What GitHub answers. Everything else goes where it went before. */
let latest = 'v99.0.0'
let calls = 0
const before = globalThis.fetch

beforeAll(async () => {
  server = await createTestServer()
  await server.addUser(EMAIL, PASSWORD, 'Amina')
}, 60_000)
afterAll(() => server?.database.db.close())
beforeEach(() => {
  Object.assign(phone, { native: true, permission: 'granted', sent: [], asked: 0 })
  latest = 'v99.0.0'
  calls = 0
  globalThis.fetch = (input, init) => {
    const address = input instanceof Request ? input.url : String(input)
    if (!address.startsWith('https://api.github.com/')) return before(input, init)
    calls++
    return latest ? Promise.resolve(Response.json({ tag_name: latest })) : Promise.reject(new TypeError('offline'))
  }
})
afterEach(async () => {
  await closeApps()
  globalThis.fetch = before
})
/** Coming back to the app does what the first seconds after opening do. */
const comeBack = () => act(() => void document.dispatchEvent(new Event('visibilitychange')))

it('tells once about a newer version, with a line in the app and a notification', async () => {
  await openApp(server, '/privacy', EMAIL)
  await comeBack()
  expect(await screen.findByText('LIFEORA 99.0.0 is ready.')).toBeVisible()
  expect(screen.getByRole('link', { name: 'Download' })).toHaveAttribute('href', 'https://github.com/AzimImtiaz/Lifeora/releases/latest/download/LIFEORA-release.apk')
  await waitFor(() => expect(readUpdates().told).toBe('99.0.0'))
  expect(phone.sent.map(({ body }) => body)).toEqual(['Version 99.0.0 is ready. Open LIFEORA to download it.'])
  // Not again on the same day.
  await comeBack()
  expect([calls, phone.sent.length, phone.asked]).toEqual([1, 1, 0])
  await press('Later')
  expect(screen.queryByText('LIFEORA 99.0.0 is ready.')).toBeNull()
})

it('checks when asked, says what it found, and can be turned off', async () => {
  latest = `v${VERSION}`
  await openApp(server, '/settings', EMAIL)
  const settings = await card('App updates')
  expect(settings).toHaveTextContent(`Version ${VERSION}`)
  await press('Check for updates')
  await waitFor(() => expect(settings).toHaveTextContent('You have the newest version.'))
  latest = ''
  await press('Check for updates')
  await waitFor(() => expect(settings).toHaveTextContent('Could not check for updates.'))
  latest = 'v99.1.0'
  await press('Check for updates')
  expect(await screen.findByRole('link', { name: 'Download 99.1.0' })).toBeVisible()
  await userEvent.click(screen.getByLabelText('Tell me about new versions'))
  expect(screen.queryByRole('link', { name: 'Download' })).toBeNull()
  const asked = calls
  localStorage.setItem('lifeora-updates', JSON.stringify({ on: false }))
  await comeBack()
  expect(calls).toBe(asked)
})

it('stays quiet without permission, and never looks on the website', async () => {
  phone.permission = 'denied'
  await openApp(server, '/settings', EMAIL)
  await comeBack()
  expect(await screen.findByRole('link', { name: 'Download' })).toBeVisible()
  expect([phone.sent.length, phone.asked]).toEqual([0, 0])
  cleanup()
  await closeApps()
  phone.native = false
  calls = 0
  await openApp(server, '/settings', EMAIL)
  await comeBack()
  expect(await card('App updates')).toHaveTextContent('The website always shows the newest version.')
  expect(calls).toBe(0)
})
