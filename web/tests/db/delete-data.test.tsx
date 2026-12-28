import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { NOT_SAVED, TABLES } from '../../src/backup/tables'
import { card, closeApps, dialog, openApp, PASSWORD, press } from './app'
import { day, ROWS, type Ids } from './rows'
import { createTestServer, type TestServer } from './server'

const AMINA = 'amina@example.test'
const RAFI = 'rafi@example.test'
let server: TestServer
let amina = ''
let rafi = ''
beforeEach(async () => {
  server = await createTestServer()
  amina = await server.addUser(AMINA, PASSWORD, 'Amina')
  rafi = await server.addUser(RAFI, PASSWORD, 'Rafi')
}, 30_000)
afterEach(async () => {
  vi.unstubAllGlobals()
  await closeApps()
  await server.database.db.close()
})
const names = [...TABLES.map(({ name }) => name), 'study_timers']
const sql = async (text: string, values: unknown[] = []) => (await server.database.db.query<Record<string, unknown>>(text, values)).rows
const now = () => Math.floor(Date.now() / 1000)
const wipe = (user: string | null, amr?: object[]) => server.database.as(user, (tx) => tx.query<{ n: number }>('select public.delete_my_data() as n'), amr && { amr })
/** How many rows each table holds for one person. */
async function counts(user: string) {
  const found: Record<string, unknown> = {}
  for (const name of names) found[name] = (await sql(`select count(*)::int as n from public.${name} where user_id = $1`, [user]))[0]?.n
  return found
}
/** One row in every table, some of which refuse to be deleted in the wrong order. */
async function fill(user: string) {
  const ids: Ids = { user }
  for (const [table, row] of Object.entries(ROWS)) ids[table] = await server.database.insert(user, table, row(ids))
  await server.database.insert(user, 'savings_entries', { savings_goal_id: ids.savings_goals, amount: -400, saved_on: day })
}

it('knows every table that holds entries of a person', async () => {
  const tables = await sql(`select c.relname as name from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attname = 'user_id' where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'`)
  expect([...names, 'ai_usage', 'profiles'].sort()).toEqual(tables.map(({ name }) => name).sort())
  expect(NOT_SAVED.sort()).toEqual(['ai_usage', 'study_timers'])
})

it('deletes every entry of the caller only, and only soon after the password', async () => {
  await fill(amina)
  await fill(rafi)
  await sql(`update public.profiles set currency = 'EUR', remind_days_before = 7, water_sizes_ml = '{100}', appearance = '{"theme":"warm"}', avatar_path = user_id || '/profile/' || gen_random_uuid()`)
  const theirs = await counts(rafi)
  expect(Object.entries(await counts(amina)).filter(([, n]) => !n)).toEqual([])
  await expect(wipe(null)).rejects.toThrow(/permission denied/)
  await expect(wipe(amina)).rejects.toThrow(/Enter your password again/)
  await expect(wipe(amina, [{ method: 'password', timestamp: now() - 700 }])).rejects.toThrow(/Enter your password again/)
  expect((await wipe(amina, [{ method: 'password', timestamp: now() }])).rows[0]?.n).toBeGreaterThan(50)
  expect(Object.entries(await counts(amina)).filter(([, n]) => n)).toEqual([])
  expect(await counts(rafi)).toEqual(theirs)
  const profile = 'select display_name::text, currency::text, remind_days_before, water_sizes_ml, appearance, avatar_path is null as plain from public.profiles where user_id = $1'
  expect(await sql(profile, [amina])).toEqual([{ display_name: 'Amina', currency: 'EUR', remind_days_before: 1, water_sizes_ml: [250, 500], appearance: {}, plain: true }])
  expect(await sql(profile, [rafi])).toMatchObject([{ remind_days_before: 7, plain: false }])
  expect(await sql('select 1 from auth.users where id = $1', [amina])).toHaveLength(1)
}, 60_000)

it('explains, asks twice, and deletes entries, files and what the device remembers', async () => {
  const { client } = await openApp(server, '/settings/delete-data', AMINA)
  await client.storage.from('attachments').upload(`${amina}/note.txt`, new Blob(['x'], { type: 'text/plain' }))
  server.files.set(`attachments/${rafi}/theirs.txt`, { ...[...server.files.values()][0] } as never)
  await server.database.insert(amina, 'tasks', { title: 'Mine' })
  await server.database.insert(rafi, 'tasks', { title: 'Theirs' })
  localStorage.setItem(`lifeora-seen:${amina}:tasks`, JSON.stringify({ version: 1, at: Date.now(), data: 'Mine' }))
  expect(within(await card('This stays')).getByText(/^Your account: email address/)).toBeVisible()
  await press('Delete all data')
  const box = await dialog('Delete all data')
  await userEvent.type(within(box).getByLabelText('Your password'), 'wrong password')
  await press('Delete all my data', box)
  expect(within(box).getByText('Type DELETE in capital letters.')).toBeVisible()
  await userEvent.type(within(box).getByLabelText('Type DELETE to confirm'), 'DELETE')
  await press('Delete all my data', box)
  expect(await within(box).findByText('The password is incorrect.')).toBeVisible()
  expect(await sql('select 1 from public.tasks')).toHaveLength(2)
  await userEvent.clear(within(box).getByLabelText('Your password'))
  await userEvent.type(within(box).getByLabelText('Your password'), PASSWORD)
  await press('Delete all my data', box)
  expect(await screen.findByText('1 entry was deleted, with all files. Your account is still there.')).toBeVisible()
  expect(await sql('select title::text from public.tasks')).toEqual([{ title: 'Theirs' }])
  expect([...server.files.keys()]).toEqual([`attachments/${rafi}/theirs.txt`])
  expect(localStorage.getItem(`lifeora-seen:${amina}:tasks`)).toBeNull()
  // Still signed in.
  await userEvent.click(screen.getByRole('link', { name: 'Go to the Dashboard' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible()
}, 30_000)

it('keeps a private photo with the profile, and takes the old one away', async () => {
  vi.stubGlobal('createImageBitmap', () => Promise.resolve({ width: 800, height: 600, close: () => undefined }))
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) => done(new Blob([crypto.randomUUID()], { type: 'image/jpeg' })))
  await openApp(server, '/account', AMINA)
  const picture = new File(['x'], 'me.png', { type: 'image/png' })
  await userEvent.upload(await screen.findByLabelText('Add a photo'), picture)
  const first = (await screen.findByAltText('Your profile photo')).getAttribute('src')
  expect(first).toMatch(/^data:image\/jpeg/)
  await userEvent.upload(await screen.findByLabelText('Change photo'), picture)
  await waitFor(() => expect(screen.getByAltText('Your profile photo').getAttribute('src')).not.toBe(first))
  const [{ avatar_path: path } = {}] = await sql('select avatar_path from public.profiles where user_id = $1', [amina])
  expect([...server.files.keys()]).toEqual([`attachments/${String(path)}`])
  // Nobody can point their profile at someone else's file.
  await expect(server.database.as(rafi, (tx) => tx.query('update public.profiles set avatar_path = $1 where user_id = $2', [path, rafi]))).rejects.toThrow(/check constraint/)
  await press('Remove photo')
  await press('Remove photo', await dialog('Remove photo'))
  await waitFor(() => expect(server.files.size).toBe(0))
  await userEvent.type(screen.getByLabelText('Full name'), ' Khan')
  expect(screen.getByText('You have changes that are not saved yet.')).toBeVisible()
  await press('Save profile')
  expect(await screen.findByText('Profile saved.')).toBeVisible()
  expect(screen.getByLabelText('Email address')).toHaveValue(AMINA)
}, 30_000)
