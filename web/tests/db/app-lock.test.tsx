import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider } from 'react-router/dom'
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { AuthProvider } from '../../src/auth/AuthProvider'
import { createAuthClient } from '../../src/auth/client'
import { AppLock } from '../../src/lock/AppLock'
import { saveLock } from '../../src/lock/settings'
import { readyRouter } from '../../src/test/router'
import { PASSWORD, press } from './app'
import { createTestServer, type TestServer } from './server'

const phone = vi.hoisted(() => ({
  answers: [] as (string | true)[],
  asked: [] as { reason?: string; allowDeviceCredential?: boolean }[],
  secure: true,
  finger: true,
  hidden: [] as boolean[],
  state: new Set<(state: { isActive: boolean }) => void>(),
}))
vi.mock('@aparajita/capacitor-biometric-auth', () => ({
  AndroidBiometryStrength: { weak: 0, strong: 1 },
  BiometricAuth: {
    checkBiometry: () => Promise.resolve({ strongBiometryIsAvailable: phone.finger, deviceIsSecure: phone.secure }),
    authenticate: (options: { reason?: string }) => {
      phone.asked.push(options)
      const answer = phone.answers.shift() ?? 'userCancel'
      return answer === true ? Promise.resolve() : Promise.reject(Object.assign(new Error('native text'), { code: answer }))
    },
  },
}))
vi.mock('@capacitor/app', () => ({
  App: {
    addListener: (_name: string, listener: (state: { isActive: boolean }) => void) => {
      phone.state.add(listener)
      return Promise.resolve({ remove: () => Promise.resolve(phone.state.delete(listener)) })
    },
  },
}))
vi.mock('@capacitor/core', () => ({ registerPlugin: () => ({ hide: ({ hidden }: { hidden: boolean }) => Promise.resolve(void phone.hidden.push(hidden)), choose: () => Promise.resolve() }) }))
vi.mock('../../src/native', async (load) => ({ ...(await load<object>()), isNative: () => true }))

const EMAIL = 'amina@example.test'
let server: TestServer
let user = ''
const requests: string[] = []
const opened: { dispose?: () => Promise<void> }[] = []

beforeAll(async () => {
  server = await createTestServer()
  user = await server.addUser(EMAIL, PASSWORD, 'Amina')
  await server.database.insert(user, 'tasks', { title: 'Private task', due_on: '2020-01-01' })
}, 60_000)
afterAll(() => server?.database.db.close())
beforeEach(() => {
  Object.assign(phone, { answers: [], asked: [], secure: true, finger: true, hidden: [] })
  requests.length = 0
})
afterEach(async () => {
  for (const auth of opened.splice(0)) await auth.dispose?.()
  localStorage.clear()
  vi.useRealTimers()
})

/** Starts the app the way main.tsx does. */
async function start(path: string, signIn = true) {
  const client = await createAuthClient(
    { url: 'https://project.supabase.test', key: 'sb_publishable_test' },
    { global: { fetch: (input, init) => (requests.push(new URL(new Request(input, init).url).pathname), server.handle(new Request(input, init))) }, auth: { autoRefreshToken: false } },
  )
  opened.push(client.auth)
  if (signIn) await client.auth.signInWithPassword({ email: EMAIL, password: PASSWORD })
  requests.length = 0
  const router = await readyRouter(path)
  const view = render(
    <AuthProvider client={client}>
      <AppLock>
        <RouterProvider router={router} />
      </AppLock>
    </AuthProvider>,
  )
  return { ...view, client, router }
}
const lockScreen = () => screen.findByRole('dialog', { name: 'LIFEORA is locked' })
const leave = (isActive: boolean) => act(async () => phone.state.forEach((listener) => listener({ isActive })))

it('shows and loads nothing before the owner is known, and opens after the fingerprint', async () => {
  saveLock(user, { on: true, minutes: 0 })
  phone.answers = ['authenticationFailed', true]
  await start('/tasks')
  const box = await lockScreen()
  expect(await within(box).findByText('That did not work. Try again.')).toBeVisible()
  expect(phone.asked).toMatchObject([{ allowDeviceCredential: true }])
  expect(document.body).not.toHaveTextContent('Private task')
  expect(requests.filter((path) => path.startsWith('/rest/'))).toEqual([])
  expect(phone.hidden.at(-1)).toBe(true)
  await press('Unlock', box)
  expect(await screen.findByText('Private task')).toBeVisible()
  expect(screen.queryByRole('dialog', { name: 'LIFEORA is locked' })).not.toBeInTheDocument()
})

it('locks again after the chosen time away, and keeps the page behind it', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 28, 9) })
  saveLock(user, { on: true, minutes: 5 })
  phone.answers = [true]
  await start('/search')
  await userEvent.type(await screen.findByRole('searchbox'), 'zebra')
  await leave(false)
  vi.setSystemTime(new Date(2026, 11, 28, 9, 4))
  await leave(true)
  expect(screen.queryByRole('dialog', { name: 'LIFEORA is locked' })).not.toBeInTheDocument()
  await leave(false)
  vi.setSystemTime(new Date(2026, 11, 28, 9, 10))
  phone.answers = ['userCancel', true]
  await leave(true)
  const box = await lockScreen()
  // The back button and Escape do not open it.
  fireEvent(box, new Event('cancel', { cancelable: true }))
  expect(box).toHaveAttribute('open')
  await press('Unlock', box)
  await waitFor(() => expect(box).not.toBeInTheDocument())
  expect(screen.getByRole('searchbox', { hidden: true })).toHaveValue('zebra')
  // Going to the phone's PIN page and back is not leaving.
  await leave(true)
  expect(screen.queryByRole('dialog', { name: 'LIFEORA is locked' })).not.toBeInTheDocument()
})

it('is turned on and off only by the owner', async () => {
  await start('/settings/app-lock')
  await press('Turn on app lock')
  expect(await screen.findByText('That was cancelled. Try again when you are ready.')).toBeVisible()
  expect(screen.getByText('App lock is off.')).toBeVisible()
  phone.answers = [true]
  await press('Turn on app lock')
  expect(await screen.findByText('App lock is on.')).toBeVisible()
  await userEvent.selectOptions(screen.getByLabelText('Lock again'), '5')
  expect(localStorage.getItem('lifeora-app-lock')).toBe(JSON.stringify({ [user]: { on: true, minutes: 5 } }))
  await press('Turn off app lock')
  expect(screen.getByText('App lock is on.')).toBeVisible()
  phone.answers = [true]
  await press('Turn off app lock')
  expect(await screen.findByText('App lock is off.')).toBeVisible()
  expect(phone.hidden.slice(-2)).toEqual([true, false])
})

it('explains a phone without a fingerprint and one without any lock', async () => {
  phone.finger = false
  const view = await start('/settings/app-lock')
  expect(await screen.findByText(/^No fingerprint is set up/)).toBeVisible()
  expect(screen.getByRole('button', { name: 'Turn on app lock' })).toBeEnabled()
  view.unmount()
  phone.secure = false
  await start('/settings/app-lock', false)
  expect(await screen.findByText(/^This phone has no screen lock/)).toBeVisible()
  expect(screen.getByRole('button', { name: 'Turn on app lock' })).toBeDisabled()
})

it('always leaves a way out: signing out, and in again with the password', async () => {
  saveLock(user, { on: true, minutes: 0 })
  phone.answers = ['noDeviceCredential']
  const { client } = await start('/tasks')
  const box = await lockScreen()
  expect(await within(box).findByText(/no screen lock any more/)).toBeVisible()
  await press('Sign out instead', box)
  await waitFor(() => expect(box).not.toBeInTheDocument())
  expect(document.body).not.toHaveTextContent('Private task')
  await act(async () => void (await client.auth.signInWithPassword({ email: EMAIL, password: PASSWORD })))
  expect(await screen.findByText('Private task')).toBeVisible()
  expect(screen.queryByRole('dialog', { name: 'LIFEORA is locked' })).not.toBeInTheDocument()
})
