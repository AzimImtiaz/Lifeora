import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { saveReminder } from '../../src/backup/reminder'
import { closeApps, dialog, openApp, press, PASSWORD } from './app'
import { createTestServer, type TestServer } from './server'

const AMINA = 'amina@example.test'
const RAFI = 'rafi@example.test'
let server: TestServer
let amina: string
let rafi: string
beforeEach(async () => {
  server = await createTestServer()
  amina = await server.addUser(AMINA, PASSWORD, 'Amina')
  rafi = await server.addUser(RAFI, PASSWORD, 'Rafi')
}, 30_000)
afterEach(async () => {
  vi.useRealTimers()
  await closeApps()
  await server.database.db.close()
})
const add = (table: string, values: Record<string, unknown>, user = amina) => server.database.insert(user, table, values)
const count = async (table: string) => (await server.database.db.query<{ n: number }>(`select count(*)::int as n from ${table}`)).rows[0]?.n
const now = () => Math.floor(Date.now() / 1000)
const erase = (user: string | null, amr?: object[]) => server.database.as(user, (tx) => tx.query('select public.delete_my_account()'), amr && { amr })

it('finds entries of every module by their words, only one’s own, and treats special characters as text', async () => {
  const subject = await add('subjects', { name: 'Blue physics' })
  await add('chapters', { subject_id: subject, title: 'Blue light' })
  await add('tasks', { title: 'Paint blue wall' })
  await add('transactions', { type: 'expense', amount: 5, occurred_on: '2026-12-01', notes: 'Blue pen' })
  await add('students', { name: 'Blue Student' })
  await add('workouts', { name: 'Blue run', performed_on: '2026-12-01' })
  await add('foods', { name: 'Blueberries', serving: '100 g' })
  const tracker = await add('trackers', { name: 'Mood' })
  const field = await add('tracker_fields', { tracker_id: tracker, label: 'Word', type: 'text' })
  await add('tracker_records', { tracker_id: tracker, recorded_on: '2026-12-01', data: { [field]: 'blue' } })
  await add('tasks', { title: 'Blue secret' }, rafi)
  await add('tasks', { title: '100% done' })
  const { router } = await openApp(server, '/', AMINA)
  await screen.findByRole('heading', { level: 1, name: 'Dashboard' })
  await screen.findAllByRole('link', { name: 'Search' })
  act(() => void fireEvent.keyDown(window, { key: 'k', ctrlKey: true }))
  const box = await screen.findByLabelText('Words to look for')
  expect(router.state.location.pathname).toBe('/search')
  await waitFor(() => expect(box).toHaveFocus())
  await userEvent.type(box, 'blue')
  for (const name of ['Blue physics', 'Blue light', 'Paint blue wall', 'Blue pen', 'Blue Student', 'Blue run', 'Blueberries', 'Mood']) expect(await screen.findByRole('link', { name })).toBeVisible()
  expect(screen.queryByText('Blue secret')).not.toBeInTheDocument()
  await userEvent.clear(box)
  await userEvent.type(box, '0%')
  expect(await screen.findByRole('link', { name: '100% done' })).toBeVisible()
  await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(1))
  await userEvent.clear(box)
  await userEvent.type(box, '%%')
  await screen.findByText('Nothing found')
}, 60_000)

it('is closed to visitors', async () => {
  for (const call of ["search_everything('blue')", 'my_files()', 'delete_my_account()']) await expect(server.database.as(null, (tx) => tx.query(`select public.${call}`))).rejects.toThrow(/permission denied/)
})

it('deletes only the caller, only soon after the password, and only once the files are gone', async () => {
  await add('tasks', { title: 'Mine' })
  await add('tasks', { title: 'Theirs' }, rafi)
  await expect(erase(amina)).rejects.toThrow(/Enter your password again/)
  await expect(erase(amina, [{ method: 'password', timestamp: now() - 700 }])).rejects.toThrow(/Enter your password again/)
  await expect(erase(amina, [{ method: 'otp', timestamp: now() }])).rejects.toThrow(/Enter your password again/)
  await server.database.as(amina, (tx) => tx.query("insert into storage.objects (bucket_id, name) values ('attachments', $1)", [`${amina}/a.txt`]))
  await expect(erase(amina, [{ method: 'password', timestamp: now() }])).rejects.toThrow(/files have to be deleted first/)
  await server.database.db.query('delete from storage.objects')
  await erase(amina, [{ method: 'password', timestamp: now() }])
  expect((await server.database.db.query('select title::text from public.tasks')).rows).toEqual([{ title: 'Theirs' }])
  expect((await server.database.db.query('select 1 from auth.users where id = any ($1)', [[amina, rafi]])).rows).toHaveLength(1)
})

it('deletes the account from the page, with its files, and leaves others alone', async () => {
  const { client } = await openApp(server, '/account', AMINA)
  await client.storage.from('attachments').upload(`${amina}/note.txt`, new Blob(['x'], { type: 'text/plain' }))
  await add('tasks', { title: 'Theirs' }, rafi)
  await press('Delete my account')
  const box = await dialog('Delete my account')
  await userEvent.type(within(box).getByLabelText('Your password'), 'wrong password')
  await userEvent.type(within(box).getByLabelText('Type DELETE to confirm'), 'delete')
  await press('Delete everything', box)
  expect(within(box).getByText('Type DELETE in capital letters.')).toBeVisible()
  await userEvent.clear(within(box).getByLabelText('Type DELETE to confirm'))
  await userEvent.type(within(box).getByLabelText('Type DELETE to confirm'), 'DELETE')
  await press('Delete everything', box)
  expect(await within(box).findByText('The password is incorrect.')).toBeVisible()
  expect(await count('auth.users')).toBeGreaterThan(1)
  await userEvent.clear(within(box).getByLabelText('Your password'))
  await userEvent.type(within(box).getByLabelText('Your password'), PASSWORD)
  await press('Delete everything', box)
  await screen.findByRole('heading', { level: 1, name: 'Sign in' })
  expect(server.files.size).toBe(0)
  expect((await server.database.db.query('select 1 from auth.users where id = $1', [amina])).rows).toEqual([])
  expect(await count('public.tasks')).toBe(1)
  await userEvent.type(screen.getByLabelText('Email'), AMINA)
  await userEvent.type(screen.getByLabelText('Password'), PASSWORD)
  await press('Sign in')
  await screen.findByText('The email or password is incorrect.')
}, 60_000)

it('reminds of a backup when one is due, and exports readable entries', async () => {
  const saved: Blob[] = []
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: (blob: Blob) => (saved.push(blob), 'blob:x'), revokeObjectURL: () => undefined }))
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
  await add('tasks', { title: 'Mine' })
  await add('tasks', { title: 'Theirs' }, rafi)
  const { router } = await openApp(server, '/settings/backup', AMINA)
  await userEvent.selectOptions(await screen.findByLabelText('Remind me to back up'), 'daily')
  await press('Export my entries')
  await waitFor(() => expect(saved).toHaveLength(1))
  const text = (await saved[0]?.text()) ?? ''
  expect(JSON.parse(text)).toMatchObject({ app: 'LIFEORA', tasks: [{ title: 'Mine' }] })
  expect(text).not.toContain('Theirs')
  await act(() => router.navigate('/'))
  await screen.findByText('It is time for a new backup.')
  act(() => void saveReminder(amina, { last: new Date().toISOString() }))
  await act(() => router.navigate('/settings'))
  await act(() => router.navigate('/'))
  await screen.findByRole('heading', { level: 1, name: 'Dashboard' })
  expect(screen.queryByText('It is time for a new backup.')).not.toBeInTheDocument()
}, 60_000)
