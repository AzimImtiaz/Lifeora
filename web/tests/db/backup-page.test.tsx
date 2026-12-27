import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { forgetDrive } from '../../src/backup/drive'
import { fakeGoogle, type FakeGoogle } from '../../src/test/fakeGoogle'
import { card, closeApps, dialog, openApp, press } from './app'
import { createTestServer, type TestServer } from './server'

const EMAIL = 'amina@example.test'
const PASSWORD = 'a long backup password'
let server: TestServer
let user: string
let saved: { name: string; blob: Blob }[] = []
let google: FakeGoogle
beforeAll(async () => {
  server = await createTestServer()
  user = await server.addUser(EMAIL, 'correct horse battery', 'Amina')
  await server.addUser('bilal@example.test', 'correct horse battery', 'Bilal')
}, 60_000)
afterAll(() => server?.database.db.close())
beforeEach(async () => {
  saved = []
  forgetDrive()
  google = fakeGoogle()
  vi.stubGlobal('google', google.sdk)
  vi.stubGlobal('fetch', google.fetch)
  vi.stubGlobal('showSaveFilePicker', ({ suggestedName: name }: { suggestedName: string }) =>
    Promise.resolve({ createWritable: () => Promise.resolve({ write: (blob: Blob) => Promise.resolve(void saved.push({ name, blob })), close: () => Promise.resolve() }) }),
  )
  await server.database.db.query('delete from public.tasks')
  await server.database.insert(user, 'tasks', { title: 'Keep me' })
})
afterEach(async () => {
  await closeApps()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})
const titles = async () => (await server.database.db.query<{ title: string }>('select title from public.tasks order by title')).rows.map(({ title }) => title)

async function make() {
  const box = await card('Make a backup')
  await userEvent.type(within(box).getByLabelText('Password for this backup'), PASSWORD)
  await userEvent.type(within(box).getByLabelText('Repeat the password'), PASSWORD)
  await press('Make backup', box)
  return screen.findByRole('heading', { name: 'Your backup is ready' }, { timeout: 5000 })
}
async function preview(password = PASSWORD) {
  const box = await dialog('Restore backup')
  await userEvent.type(within(box).getByLabelText('Backup password'), password)
  await press('Show what is inside', box)
  return box
}
const choose = async (blob: Blob, name = 'my.lifeora') => userEvent.upload(await screen.findByLabelText('Restore from a file'), new File([blob], name))

it('saves an encrypted file to the device and restores it only after a preview and a confirmation', async () => {
  await openApp(server, '/settings/backup', EMAIL)
  expect(await screen.findByRole('button', { name: 'Save to this device' })).toBeDisabled()
  expect(screen.getByText(/cannot do this in the background or on a schedule/)).toBeInTheDocument()
  await press('Make backup')
  expect(await screen.findByText('Use at least 10 characters.', { selector: '.error' })).toBeInTheDocument()
  await make()
  await press('Save to this device')
  expect(await screen.findByText('Saved.')).toBeInTheDocument()
  expect(saved[0]?.name).toMatch(/^lifeora-backup-\d{4}-\d\d-\d\d-\d{4}\.lifeora$/)
  const file = saved[0]?.blob ?? new Blob()
  expect(await file.text()).not.toContain('Keep me')

  await server.database.db.query('delete from public.tasks')
  await server.database.insert(user, 'tasks', { title: 'Newer' })
  await choose(file)
  let box = await preview('not the password')
  expect(await within(box).findByText(/does not open the backup/)).toBeInTheDocument()
  await userEvent.clear(within(box).getByLabelText('Backup password'))
  box = await preview()
  const add = await within(box).findByRole('button', { name: 'Add 1 entry' }, { timeout: 5000 })
  expect(add).toBeDisabled()
  expect(await titles()).toEqual(['Newer'])
  await userEvent.click(within(box).getByLabelText('I have read this and want to restore'))
  await userEvent.click(add)
  expect(await within(box).findByText(/1 entry added. The entries you had are unchanged./)).toBeInTheDocument()
  expect(await titles()).toEqual(['Keep me', 'Newer'])
  await userEvent.click(within(box).getAllByRole('button', { name: 'Close' })[1] as HTMLElement)
  expect(screen.queryByRole('dialog')).toBeNull()

  await choose(file)
  box = await preview()
  expect(await within(box).findByText('Everything in this backup is already in your account.', {}, { timeout: 5000 })).toBeInTheDocument()
}, 30_000)

it('refuses a wrong or damaged file before asking anything', async () => {
  await openApp(server, '/settings/backup', EMAIL)
  await choose(new Blob(['hello']), 'notes.txt')
  expect(await screen.findByText('This is not a LIFEORA backup file.')).toBeInTheDocument()
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByText(/Google Drive is not set up in this copy/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Google Drive/ })).toBeNull()
})

it('keeps the dialog open while it restores', async () => {
  await openApp(server, '/settings/backup', EMAIL)
  await make()
  await press('Save to this device')
  await screen.findByText('Saved.')
  await server.database.db.query('delete from public.tasks')
  await choose(saved[0]?.blob ?? new Blob())
  const box = await preview()
  await userEvent.click(await within(box).findByLabelText('I have read this and want to restore', {}, { timeout: 5000 }))
  const handle = server.handle
  let go = () => {}
  const held = new Promise<void>((resolve) => (go = resolve))
  server.handle = async (request) => {
    if (request.url.includes('/rpc/')) await held
    return handle(request)
  }
  try {
    await userEvent.click(within(box).getByRole('button', { name: 'Add 1 entry' }))
    expect(within(box).getByRole('button', { name: 'Close' })).toBeDisabled()
    const leaving = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(leaving)
    expect(leaving.defaultPrevented).toBe(true)
    act(() => (box as HTMLDialogElement).dispatchEvent(new Event('close')))
    expect(box).toBeInTheDocument()
    go()
    expect(await within(box).findByText(/1 entry added/)).toBeInTheDocument()
  } finally {
    server.handle = handle
  }
}, 20_000)

it('keeps Google Drive separate from signing in, and uses the same file and the same restore', async () => {
  vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'client-id')
  const { client } = await openApp(server, '/settings/backup', EMAIL)
  // Being signed in to LIFEORA asks Google for nothing.
  await screen.findByRole('button', { name: 'Connect Google Drive' })
  expect(google.asked).toEqual([])
  await make()
  await press('Connect Google Drive')
  expect(await screen.findByText('There are no backups in this Google Drive yet.')).toBeInTheDocument()
  await press('Save to Google Drive')
  expect(await screen.findByText('Saved in your Google Drive.')).toBeInTheDocument()
  await press('Save to this device')
  await screen.findByText('Saved.')
  // The same encrypted file went to both places.
  expect(await google.files[0]?.blob.text()).toBe(await saved[0]?.blob.text())

  await server.database.db.query('delete from public.tasks')
  await press(/^Restore lifeora-backup/)
  const box = await preview()
  await userEvent.click(await within(box).findByLabelText('I have read this and want to restore', {}, { timeout: 5000 }))
  await press('Add 1 entry', box)
  expect(await within(box).findByText(/1 entry added/)).toBeInTheDocument()
  expect(await titles()).toEqual(['Keep me'])
  await userEvent.click(within(box).getAllByRole('button', { name: 'Close' })[1] as HTMLElement)

  await press(/^Delete lifeora-backup/)
  await press('Move to trash', await dialog('Move to trash'))
  expect(await screen.findByText('There are no backups in this Google Drive yet.')).toBeInTheDocument()
  // Disconnecting leaves the device and the account alone.
  await press('Disconnect')
  expect(await screen.findByRole('button', { name: 'Connect Google Drive' })).toBeInTheDocument()
  expect(google.revoked).toEqual(['drive-token'])
  expect(screen.getByRole('button', { name: 'Save to this device' })).toBeEnabled()

  // Signing out ends the permission too.
  await press('Connect Google Drive')
  await screen.findByRole('button', { name: 'Disconnect' })
  await act(() => client.auth.signOut())
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Disconnect' })).toBeNull())
  await client.auth.signInWithPassword({ email: EMAIL, password: 'correct horse battery' })
  expect(await screen.findByRole('button', { name: 'Connect Google Drive' })).toBeInTheDocument()
}, 30_000)

it('needs an account, and is linked from Settings', async () => {
  const { router } = await openApp(server, '/settings/backup')
  expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
  await act(() => router.navigate('/settings'))
  expect(await screen.findByText('Sign in to back up your account.')).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'Open Backup and restore' })).toBeNull()
  await closeApps()
})
