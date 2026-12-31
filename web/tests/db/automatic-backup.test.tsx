import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { automaticDue, backUpNow, KEPT, readAutomatic, wasAsked } from '../../src/backup/automatic'
import { addToHistory, readHistory } from '../../src/backup/history'
import { inspect, unlock } from '../../src/backup/format'
import { card, closeApps, dialog, openApp, PASSWORD, press } from './app'
import { createTestServer, type TestServer } from './server'

const phone = vi.hoisted(() => ({ files: new Map<string, Blob>(), full: false }))
/** jsdom has no database of its own. The real one is checked in a browser, see docs/features.md. */
const keys = vi.hoisted(() => new Map<string, CryptoKey>())
vi.mock('../../src/backup/vault', () => ({
  keepKey: (user: string, key: CryptoKey) => Promise.resolve(void keys.set(user, key)),
  readKey: (user: string) => Promise.resolve(keys.get(user)),
  forgetKey: (user: string) => Promise.resolve(void keys.delete(user)),
}))
vi.mock('../../src/native', async (load) => ({
  ...(await load<object>()),
  isNative: () => true,
  saveInDocuments: (name: string, blob: Blob) => (phone.full ? Promise.reject(new Error('no space')) : Promise.resolve(void phone.files.set(name, blob))),
  readFromDocuments: (name: string) => (phone.files.has(name) ? Promise.resolve(phone.files.get(name)) : Promise.reject(new Error('gone'))),
  removeFromDocuments: (name: string) => Promise.resolve(void phone.files.delete(name)),
}))

const EMAIL = 'amina@example.test'
const SECRET = 'a long backup password'
let server: TestServer
let user = ''
beforeAll(async () => {
  server = await createTestServer()
  user = await server.addUser(EMAIL, PASSWORD, 'Amina')
}, 60_000)
afterAll(() => server?.database.db.close())
beforeEach(async () => {
  phone.files.clear()
  phone.full = false
  keys.clear()
  await server.database.db.query('delete from public.tasks')
  await server.database.insert(user, 'tasks', { title: 'Keep me' })
})
afterEach(async () => {
  vi.useRealTimers()
  await closeApps()
})

async function turnOn(often: string) {
  const box = await card('Automatic backup')
  await userEvent.selectOptions(within(box).getByLabelText('How often'), often)
  await userEvent.type(within(box).getByLabelText('Password for automatic backups'), SECRET)
  await userEvent.type(within(box).getByLabelText('Repeat this password'), SECRET)
  await press('Turn on automatic backup', box)
}

it('makes the first backup at once, never keeps the password, and restores from the history', async () => {
  await openApp(server, '/settings/backup', EMAIL)
  await turnOn('daily')
  expect(await screen.findByText('Automatic backup is on, every day.')).toBeVisible()
  const [[path, blob] = ['', new Blob()]] = [...phone.files]
  expect(path).toMatch(/^Automatic\/lifeora-backup-.*\.lifeora$/)
  // The typed password opens it, and it is written down nowhere.
  expect((await unlock(await inspect(blob), SECRET)).data).toMatchObject({ tables: { tasks: [{ title: 'Keep me' }] } })
  expect(JSON.stringify(localStorage)).not.toContain(SECRET)
  expect(keys.get(user)?.extractable).toBe(false)
  await expect(crypto.subtle.exportKey('raw', keys.get(user) as CryptoKey)).rejects.toThrow()

  await server.database.db.query('delete from public.tasks')
  const history = await card('Backup history')
  expect(within(history).getByText(/^Automatic, on this phone, 1 entry/)).toBeVisible()
  await press(/^Restore the backup of/, history)
  const box = await dialog('Restore backup')
  await userEvent.type(within(box).getByLabelText('Backup password'), SECRET)
  await press('Show what is inside', box)
  await userEvent.click(await within(box).findByLabelText('I have read this and want to restore'))
  await press('Add 1 entry', box)
  await within(box).findByText(/^1 entry added/)
  expect((await server.database.db.query('select title::text from public.tasks')).rows).toEqual([{ title: 'Keep me' }])
}, 30_000)

it('is offered on the dashboard, every day after choosing a password once', async () => {
  localStorage.removeItem('lifeora-backup-automatic')
  const view = await openApp(server, '/', EMAIL)
  await press('Turn on daily backup')
  const box = await dialog('Daily backup')
  await press('Turn on daily backup', box)
  expect(within(box).getByText('Use at least 10 characters.')).toBeVisible()
  await userEvent.type(within(box).getByLabelText('Password for automatic backups'), SECRET)
  await userEvent.type(within(box).getByLabelText('Repeat this password'), SECRET)
  // It is offered again when the first one could not be made.
  phone.full = true
  await press('Turn on daily backup', box)
  expect(await within(box).findByText('The phone could not save the backup. Check its free space.')).toBeVisible()
  expect([readAutomatic(user).often, wasAsked(user)]).toEqual(['off', false])
  phone.full = false
  await press('Turn on daily backup', box)
  expect(await screen.findByText('Daily backup is on. The first one is saved on this phone.')).toBeVisible()
  expect(readAutomatic(user)).toEqual({ often: 'daily' })
  expect(phone.files.size).toBe(1)
  view.unmount()
  await openApp(server, '/', EMAIL)
  await screen.findByRole('heading', { name: 'Tasks' })
  expect(screen.queryByRole('button', { name: 'Turn on daily backup' })).not.toBeInTheDocument()
}, 30_000)

it('does not ask again after a no', async () => {
  localStorage.removeItem('lifeora-backup-automatic')
  const view = await openApp(server, '/', EMAIL)
  await press('No, thanks')
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Turn on daily backup' })).not.toBeInTheDocument())
  view.unmount()
  await openApp(server, '/', EMAIL)
  await screen.findByRole('heading', { name: 'Tasks' })
  expect(screen.queryByRole('button', { name: 'Turn on daily backup' })).not.toBeInTheDocument()
}, 30_000)

it('also looks when the app comes back to the front', async () => {
  await openApp(server, '/settings/backup', EMAIL)
  await turnOn('daily')
  await screen.findByText('Automatic backup is on, every day.')
  const made = phone.files.size
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], now: Date.now() + 86_400_000, shouldAdvanceTime: true })
  document.dispatchEvent(new Event('visibilitychange'))
  await vi.advanceTimersByTimeAsync(21_000)
  await waitFor(() => expect(phone.files.size).toBe(made + 1), { timeout: 5000 })
}, 30_000)

it('runs again only when due, keeps the newest ones and no empty ones', async () => {
  const { client } = await openApp(server, '/settings/backup', EMAIL)
  await turnOn('daily')
  await screen.findByText('Automatic backup is on, every day.')
  expect(automaticDue(user)).toBe(false)
  expect(automaticDue(user, Date.now() + 21 * 3_600_000)).toBe(true)
  // One the person made by hand is never removed.
  addToHistory(user, { at: '2026-01-01T00:00:00Z', place: 'device', name: 'mine', entries: 1, files: 0, size: 1, path: 'mine.lifeora' })
  phone.files.set('mine.lifeora', new Blob(['x']))
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() })
  for (let day = 0; day < KEPT + 1; day++) {
    vi.setSystemTime(Date.now() + 86_400_000)
    await backUpNow(client, user)
  }
  expect([...phone.files.keys()].filter((name) => name.startsWith('Automatic/'))).toHaveLength(KEPT)
  expect(phone.files.has('mine.lifeora')).toBe(true)
  const before = [...phone.files.keys()]
  await server.database.db.query('delete from public.tasks')
  vi.setSystemTime(Date.now() + 86_400_000)
  await backUpNow(client, user)
  expect([...phone.files.keys()]).toEqual(before)
}, 60_000)

it('says why it failed, and is not turned on when the first one fails', async () => {
  const view = await openApp(server, '/settings/backup', EMAIL)
  phone.full = true
  await turnOn('weekly')
  expect(await screen.findByText('The phone could not save the backup. Check its free space.')).toBeVisible()
  expect(readAutomatic(user)).toEqual({ often: 'off' })
  expect(keys.size).toBe(0)
  phone.full = false
  await press('Turn on automatic backup')
  await screen.findByText('Automatic backup is on, every week.')
  phone.full = true
  await expect(backUpNow(view.client, user)).rejects.toThrow('free space')
  view.unmount()
  await openApp(server, '/settings/backup', EMAIL)
  expect(await screen.findByText(/^The last one did not work: The phone could not save/)).toBeVisible()
  await press('Turn off automatic backup')
  await screen.findByLabelText('How often')
  expect(keys.size).toBe(0)
  expect(phone.files.size).toBe(1)
  // Gone from the phone, for example deleted in the file app.
  phone.files.clear()
  await press(/^Restore the backup of/)
  await waitFor(() => expect(screen.getByText(/^This backup is no longer in the folder/)).toBeVisible())
  expect(readHistory(user)).toHaveLength(1)
}, 60_000)
