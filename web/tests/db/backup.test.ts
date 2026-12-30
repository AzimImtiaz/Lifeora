// @vitest-environment node
import type { SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest'
import { createAuthClient } from '../../src/auth/client'
import { createBackupApi, type BackupApi, type Made } from '../../src/backup/api'
import { inspect, seal } from '../../src/backup/format'
import { without, type Row } from '../../src/backup/plan'
import { COMPUTED, NOT_SAVED, SETTINGS, TABLES } from '../../src/backup/tables'
import { day, ROWS, type Ids } from './rows'
import { createTestServer, type TestServer } from './server'

const PASSWORD = 'a long backup password'
const LOGIN = 'correct horse battery'
const quiet = () => undefined
let server: TestServer
let from: Person
/** Fails or answers a request instead of the server. */
let intercept: ((request: Request) => Promise<Response> | undefined) | undefined
interface Person {
  id: string
  client: SupabaseClient
  api: BackupApi
}
let people = 0
async function person(): Promise<Person> {
  const email = `person${++people}@example.test`
  const id = await server.addUser(email, LOGIN, `Person ${people}`)
  const client = await createAuthClient(
    { url: 'https://project.supabase.test', key: 'sb_publishable_test' },
    { global: { fetch: async (input, init) => (await intercept?.(new Request(input, init))) ?? server.handle(new Request(input, init)) }, auth: { autoRefreshToken: false, persistSession: false, storageKey: email } },
  )
  const { error } = await client.auth.signInWithPassword({ email, password: LOGIN })
  if (error) throw error
  return { id, client, api: createBackupApi(client, id) }
}
/** Everything a person owns, read past all rules. */
async function everything({ id }: Pick<Person, 'id'>) {
  const found: Record<string, Record<string, unknown>[]> = {}
  for (const { name } of [...TABLES, { name: 'profiles' }]) {
    found[name] = (await server.database.db.query<{ row: Record<string, unknown> }>(`select to_jsonb(t) as row from public.${name} t where user_id = $1 order by created_at, ${name === 'profiles' ? 'user_id' : 'id'}`, [id])).rows.map(({ row }) => row)
  }
  return found
}
const filesOf = ({ id }: Person) => [...server.files.keys()].filter((path) => path.startsWith(`attachments/${id}/`)).sort()
const add = (who: Person, table: string, row: Record<string, unknown>) => server.database.insert(who.id, table, row)
/** One row in every table, with real files and a chosen look. */
async function fill(who: Person) {
  const ids: Ids = { user: who.id }
  for (const [table, row] of Object.entries(ROWS)) {
    const values = row(ids)
    if (typeof values.path === 'string') expect((await who.client.storage.from('attachments').upload(values.path, new TextEncoder().encode(`content of ${table}`).buffer)).error).toBeNull()
    ids[table] = await add(who, table, values)
  }
  await add(who, 'savings_entries', { savings_goal_id: ids.savings_goals, amount: -400, saved_on: day })
  const image = `${who.id}/background/${crypto.randomUUID()}`
  await who.client.storage.from('attachments').upload(image, new TextEncoder().encode('a picture').buffer)
  expect((await who.client.from('profiles').update({ currency: 'EUR', remind_days_before: 5, water_sizes_ml: [100, 300], appearance: { theme: 'warm', background: 'image', image } }).eq('user_id', who.id)).error).toBeNull()
  return ids
}
const wipe = async ({ id }: Person) => {
  for (const { name } of [...TABLES].reverse()) await server.database.db.query(name === 'transactions' ? `delete from public.transactions where user_id = $1 and tuition_payment_id is null` : `delete from public.${name} where user_id = $1`, [id])
}
/** Someone whose entries and files are gone, with the backup made before. */
async function afterLoss() {
  const who = await person()
  await fill(who)
  const backup = await who.api.create(PASSWORD, quiet)
  await wipe(who)
  await who.client.storage.from('attachments').remove(filesOf(who).map((path) => path.replace('attachments/', '')))
  return { who, backup }
}
const open = async (who: Person, made: Made) => who.api.open(await inspect(made.blob), PASSWORD, quiet)
const restore = async (who: Person, made: Made, settings = false) => who.api.restore(await open(who, made), settings, quiet)

let ids: Ids
let made: Made
beforeAll(async () => {
  server = await createTestServer()
  from = await person()
  ids = await fill(from)
  made = await from.api.create(PASSWORD, quiet)
}, 60_000)
beforeEach(() => {
  intercept = undefined
  server.auth.state.offline = false
})
afterAll(() => server?.database.db.close())

it('covers every table, in an order the database accepts, with every reference and every single-use column', async () => {
  const { rows: tables } = await server.database.db.query<{ name: string }>(`select relname as name from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'`)
  expect([...TABLES.map(({ name }) => name), ...NOT_SAVED, 'profiles'].sort()).toEqual(tables.map(({ name }) => name).sort())
  const { rows: listed } = await server.database.db.query<{ source: string }>(`select pg_get_functiondef('public.restore_backup'::regproc) as source`)
  const allowed = [...(/allowed constant text\[\] := array\[(.*?)\]/s.exec(listed[0]?.source ?? '')?.[1] ?? '').matchAll(/'(\w+)'/g)].map(([, name]) => name)
  expect(allowed).toEqual(TABLES.map(({ name }) => name))

  const { rows: refs } = await server.database.db.query<{ child: string; parent: string; columns: string[] }>(`
    select conrelid::regclass::text as child, confrelid::regclass::text as parent, array(select attname::text from pg_attribute where attrelid = conrelid and attnum = any (conkey)) as columns
    from pg_constraint where contype = 'f' and connamespace = 'public'::regnamespace and confrelid <> 'auth.users'::regclass`)
  const names = TABLES.map(({ name }) => name)
  for (const { child, parent, columns } of refs) {
    const [table, target] = [child.replace('public.', ''), parent.replace('public.', '')]
    const column = columns.find((name) => name.endsWith('_id') && name !== 'user_id') ?? ''
    if (NOT_SAVED.includes(table) || column === 'tuition_payment_id') continue
    expect(names.indexOf(target), `${table}.${column}`).toBeLessThan(names.indexOf(table))
    const known = TABLES.find(({ name }) => name === table)?.refs ?? {}
    // A goal's tracker and field are one reference with two columns.
    expect(Object.values(known).some(([name]) => name === target), `${table} -> ${target}`).toBe(true)
  }

  const { rows: unique } = await server.database.db.query<{ name: string; columns: string[] }>(`
    select c.relname as name, array(select attname::text from pg_attribute a where a.attrelid = i.indrelid and a.attnum = any (i.indkey::int2[])) as columns
    from pg_index i join pg_class c on c.oid = i.indrelid where i.indisunique and c.relnamespace = 'public'::regnamespace`)
  for (const { name, columns } of unique) {
    const own = columns.filter((column) => column !== 'user_id')
    if (NOT_SAVED.includes(name) || name === 'profiles' || own.includes('id') || own.includes('path') || own.includes('tuition_payment_id') || own.length === 0) continue
    // Text columns inside an expression are not listed, so the known list may hold more.
    expect(TABLES.find((table) => table.name === name)?.once ?? [], name).toEqual(expect.arrayContaining(own))
  }
  const { rows: columns } = await server.database.db.query<{ name: string }>(`select attname as name from pg_attribute where attrelid = 'public.profiles'::regclass and attnum > 0 and not attisdropped`)
  expect(columns.map(({ name }) => name).filter((name) => !['user_id', 'created_at', 'updated_at'].includes(name)).sort()).toEqual([...SETTINGS].sort())
  const { rows: generated } = await server.database.db.query<{ name: string }>(`select distinct attname as name from pg_attribute where attrelid in (select oid from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r') and attgenerated <> ''`)
  expect(generated.every(({ name }) => COMPUTED.includes(name))).toBe(true)
})

it('finds nothing to do while everything is still there, and changes nothing', async () => {
  const before = await everything(from)
  const { plan } = await open(from, made)
  expect(plan.total).toMatchObject({ add: 0, changed: 0, leftOut: 0 })
  expect(plan.total.same).toBe(made.entries)
  expect(made).toMatchObject({ files: 3, missing: 0 })
  expect(await restore(from, made)).toBe(0)
  expect(await everything(from)).toEqual(before)
})

it('brings everything back after a loss, with files, links and dates', async () => {
  const who = await person()
  const own = await fill(who)
  const before = await everything(who)
  const backup = await who.api.create(PASSWORD, quiet)
  await wipe(who)
  await who.client.storage.from('attachments').remove(filesOf(who).map((path) => path.replace('attachments/', '')))
  const count = await restore(who, backup, true)
  expect(count).toBe(backup.entries)
  const after = await everything(who)
  for (const { name } of TABLES) {
    const plain = (rows: Record<string, unknown>[] = []) => rows.map((all) => without(all as Row, ['path', 'updated_at'])).map((row) => (name === 'transactions' && row.tuition_payment_id ? { ...row, id: 0, created_at: 0 } : row)).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))
    expect(plain(after[name]), name).toEqual(plain(before[name]))
  }
  const [photo] = after.progress_photos ?? []
  expect(await (await who.client.storage.from('attachments').download(String(photo?.path))).data?.text()).toBe('content of progress_photos')
  const look = after.profiles?.[0]?.appearance as { theme: string; image: string }
  expect(look.theme).toBe('warm')
  expect(await (await who.client.storage.from('attachments').download(look.image)).data?.text()).toBe('a picture')
  expect(own.tasks).toBe(after.tasks?.[0]?.id)
  // A second time there is nothing left to do.
  expect((await open(who, backup)).plan.total.add).toBe(0)
})

it('never overwrites an entry that changed, and keeps what is new', async () => {
  const who = await person()
  const own = await fill(who)
  const backup = await who.api.create(PASSWORD, quiet)
  await who.client.from('tasks').update({ title: 'Changed later' }).eq('id', own.tasks ?? '')
  await add(who, 'tasks', { title: 'New later' })
  await who.client.from('subtasks').delete().eq('id', own.subtasks ?? '')
  const { plan } = await open(who, backup)
  expect(plan.total).toMatchObject({ add: 1, changed: 1 })
  expect(await restore(who, backup)).toBe(1)
  const after = await everything(who)
  expect(after.tasks?.map((task) => task.title).sort()).toEqual(['Changed later', 'New later'])
  expect(after.subtasks).toHaveLength(1)
  // The settings of today stay unless the person asks for the old ones.
  await who.client.from('profiles').update({ currency: 'USD' }).eq('user_id', who.id)
  await restore(who, backup)
  expect((await everything(who)).profiles?.[0]?.currency).toBe('USD')
  await restore(who, backup, true)
  expect((await everything(who)).profiles?.[0]?.currency).toBe('EUR')
})

it('uses an entry with the same name instead of adding a second one', async () => {
  const who = await person()
  const own = await fill(who)
  const backup = await who.api.create(PASSWORD, quiet)
  await wipe(who)
  const category = await add(who, 'money_categories', { name: ' internet', type: 'expense' })
  const exercise = await add(who, 'exercises', { name: 'Bench press' })
  await add(who, 'daily_checkins', { day, sleep_hours: 4 })
  await restore(who, backup)
  const after = await everything(who)
  expect(after.money_categories).toHaveLength(1)
  expect(after.transactions?.find((row) => row.id === own.transactions)?.category_id).toBe(category)
  expect(after.workout_sets?.[0]?.exercise_id).toBe(exercise)
  expect(after.daily_checkins?.map((row) => row.sleep_hours)).toEqual([4])
})

it('brings back rounds of classes with the fee of that time, once, and knows fees from before there were rounds', async () => {
  const who = await person()
  const student = await add(who, 'students', { name: 'Pupil', monthly_fee: 900, fee_classes: 2, count_from: '2026-05-01' })
  await add(who, 'tuition_dues', { student_id: student, month: '2026-04-01', amount: 500 })
  for (const class_on of ['2026-05-02', '2026-05-04', '2026-05-06', '2026-05-08', '2026-05-10']) await add(who, 'attendance', { student_id: student, class_on, status: 'present' })
  await server.database.db.query('update public.students set monthly_fee = 1500 where id = $1', [student])
  const before = await everything(who)
  expect(before.tuition_dues?.map((due) => [due.round, due.amount]).sort()).toEqual([[0, 500], [1, 900], [2, 900]])
  const backup = await who.api.create(PASSWORD, quiet)
  await wipe(who)
  await restore(who, backup)
  const plain = (rows?: Record<string, unknown>[]) => rows?.map((row) => ({ ...row, updated_at: undefined }))
  expect(plain((await everything(who)).tuition_dues)).toEqual(plain(before.tuition_dues))
  expect(await restore(who, backup)).toBe(0)
})

it('refuses a backup from another account, even with its password', async () => {
  const who = await person()
  const [mine, theirs] = [await everything(who), await everything(from)]
  await expect(open(who, made)).rejects.toThrow(/belongs to another LIFEORA account/)
  expect(await everything(who)).toEqual(mine)
  expect(await everything(from)).toEqual(theirs)
  expect(filesOf(who)).toEqual([])
})

it('adds nothing when a restore is interrupted, and finishes on the next attempt', async () => {
  const { who, backup } = await afterLoss()
  const opened = await open(who, backup)
  const nothing = await everything(who)
  // The connection drops after the first file.
  let uploads = 0
  intercept = (request) => (request.url.includes('/storage/') && request.method === 'POST' && ++uploads > 1 ? Promise.reject(new TypeError('Failed to fetch')) : undefined)
  await expect(who.api.restore(opened, true, quiet)).rejects.toThrow(/nothing was added/)
  expect(await everything(who)).toEqual(nothing)
  expect(filesOf(who)).toEqual([])
  // The page closes after all files, so nothing can be tidied up.
  intercept = (request) => (request.url.includes('/rpc/') || request.method === 'DELETE' || request.method === 'GET' ? Promise.reject(new TypeError('Failed to fetch')) : undefined)
  await expect(who.api.restore(opened, true, quiet)).rejects.toThrow(/Either everything was restored or nothing was/)
  expect(await everything(who)).toEqual(nothing)
  expect(filesOf(who)).toHaveLength(3)
  intercept = undefined
  expect(await restore(who, backup, true)).toBe(backup.entries)
  expect(filesOf(who)).toHaveLength(3)
}, 20_000)

it('notices when the work was done although the answer got lost', async () => {
  const { who, backup } = await afterLoss()
  const opened = await open(who, backup)
  intercept = async (request) => {
    if (!request.url.includes('/rpc/')) return undefined as never
    await server.handle(request)
    throw new TypeError('Failed to fetch')
  }
  expect(await who.api.restore(opened, true, quiet)).toBe(backup.entries)
  expect(filesOf(who)).toHaveLength(3)
  expect((await everything(who)).tasks).toHaveLength(1)
})

it('saves all entries or none, and keeps files another tab uses', async () => {
  const { who, backup } = await afterLoss()
  const opened = await open(who, backup)
  // The same backup is restored in another tab between the preview and the confirmation, but its last file is uploaded here.
  let first = true
  intercept = async (request) => {
    if (!request.url.includes('/rpc/') || !first) return undefined as never
    first = false
    await restore(who, backup, true)
    return undefined as never
  }
  await expect(who.api.restore(opened, true, quiet)).rejects.toThrow(/changed in the meantime, so nothing was added/)
  expect((await everything(who)).tasks).toHaveLength(1)
  expect(filesOf(who)).toHaveLength(3)

  const other = await person()
  const bad = [{ id: crypto.randomUUID(), title: 'Fine', priority: 'high' }, { id: crypto.randomUUID(), title: 'x', priority: 'no such priority' }]
  const { error } = await other.client.rpc('restore_backup', { owner: other.id, entries: { projects: [{ id: crypto.randomUUID(), name: 'Kept out' }], tasks: bad }, dry_run: false })
  expect(error?.code).toBe('23514')
  expect((await everything(other)).projects).toEqual([])
})

it('lets the database refuse what does not belong in a restore', async () => {
  const who = await person()
  const call = async (entries: object, owner = who.id, settings: object | null = null) => (await who.client.rpc('restore_backup', { owner, entries, settings, dry_run: false })).error?.message
  const id = crypto.randomUUID()
  expect(await call({}, from.id)).toMatch(/another account/)
  expect(await call({ profiles: [{ id }] })).toMatch(/does not know/)
  expect(await call({ 'tasks; drop table x': [{ id }] })).toMatch(/does not know/)
  expect(await call({ tasks: [{ id, title: 'x', user_id: from.id }] })).toMatch(/does not know/)
  expect(await call({ tasks: [{ id, title: 'x', 'title) values (1); --': 1 }] })).toMatch(/does not know/)
  expect(await call({ tasks: [{ title: 'no id' }] })).toMatch(/does not know/)
  // Someone else's entry can neither be replaced nor linked to, and a file must be in the own folder.
  expect(await call({ tasks: [{ id: ids.tasks, title: 'Mine now' }] })).toMatch(/duplicate key/)
  expect(await call({ subtasks: [{ id, task_id: ids.tasks, title: 'x' }] })).toMatch(/foreign key/)
  expect(await call({ progress_photos: [{ id, taken_on: day, path: `${from.id}/photos/x` }] })).toMatch(/check constraint/)
  await call({}, who.id, { user_id: from.id, currency: 'JPY' })
  expect((await everything(who)).profiles).toMatchObject([{ user_id: who.id, currency: 'JPY' }])
  await expect(server.database.as(null, (tx) => tx.query(`select public.restore_backup('${who.id}', '{}')`))).rejects.toThrow(/permission denied/)
})

it('refuses content that opens but is not a valid backup, and one from a later version', async () => {
  const check = async (data: unknown) => from.api.open(await inspect(await seal(data, [], PASSWORD, () => Promise.resolve(null))), PASSWORD, quiet)
  const good = { version: 1, account: from.id, settings: {}, tables: {} }
  await expect(check(null)).rejects.toThrow(/cannot read/)
  await expect(check({ ...good, tables: { tasks: [{ id: 'x' }] } })).rejects.toThrow(/cannot read/)
  await expect(check({ ...good, tables: { subtasks: [{ id: ids.subtasks, task_id: 5 }] } })).rejects.toThrow(/cannot read/)
  await expect(check({ ...good, version: 2 })).rejects.toThrow(/newer version/)
  await expect(check({ ...good, tables: { moods: [] } })).rejects.toThrow(/newer version/)
  await expect(check({ ...good, tables: { tasks: [{ id: crypto.randomUUID(), title: 'x', mood: 1 }] } })).rejects.toThrow(/does not know/)
  // Missing pieces are left out or unlinked, not guessed.
  const [orphan, lost] = [crypto.randomUUID(), crypto.randomUUID()]
  const { plan } = await check({ ...good, tables: { tasks: [{ id: orphan, title: 'x', status: 'todo', project_id: lost }], subtasks: [{ id: lost, task_id: lost, title: 'x' }] } })
  expect(plan.total).toEqual({ add: 1, same: 0, changed: 0, leftOut: 1 })
  expect(plan.entries.tasks?.[0]?.project_id).toBeNull()
})

it('makes no backup at all when something cannot be read, but names files that are gone', async () => {
  const who = await person()
  await fill(who)
  intercept = (request) => (request.url.includes('/storage/') ? Promise.reject(new TypeError('Failed to fetch')) : undefined)
  await expect(who.api.create(PASSWORD, quiet)).rejects.toThrow(/no backup was made/)
  intercept = undefined
  await who.client.storage.from('attachments').remove([filesOf(who).find((path) => path.includes('background'))?.replace('attachments/', '') ?? ''])
  expect(await who.api.create(PASSWORD, quiet)).toMatchObject({ files: 2, missing: 1 })
  server.auth.state.offline = true
  await expect(who.api.create(PASSWORD, quiet)).rejects.toThrow(/could not reach the server/)
})

it('handles more rows than one answer of the server holds', async () => {
  const who = await person()
  await server.database.db.query(`insert into public.water_logs (user_id, drunk_on, amount_ml) select $1, date '2020-01-01' + n, 250 from generate_series(1, 2500) n`, [who.id])
  const backup = await who.api.create(PASSWORD, quiet)
  expect(backup.entries).toBe(2500)
  await wipe(who)
  expect(await restore(who, backup)).toBe(2500)
}, 20_000)
