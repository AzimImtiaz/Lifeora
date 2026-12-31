/* eslint-disable @typescript-eslint/no-non-null-assertion -- a missing row should stop the test right there */
import type { SupabaseClient } from '@supabase/supabase-js'
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { createAuthClient } from '../../src/auth/client'
import { createFitnessApi } from '../../src/fitness/api'
import { check } from '../../src/lib/database'
import { offlineOf, type Offline } from '../../src/offline/offline'
import { createTasksApi, type TaskInput } from '../../src/tasks/api'
import { PASSWORD } from './app'
import { places, troubles } from './offline-tools'
import { createTestServer, type TestServer } from './server'

vi.mock('../../src/offline/store', () => import('./offline-tools'))
vi.mock('../../src/offline/start', () => import('./offline-tools'))

const AMINA = 'amina@example.test'
let server: TestServer
let amina = ''
const clients: SupabaseClient[] = []
/** Lets a request through and loses its answer, as a dying connection does. */
let lose: ((request: Request) => boolean) | undefined
const row = async (text: string) => (await server.database.db.query<Record<string, unknown>>(text)).rows
const net = (on: boolean) => {
  server.auth.state.offline = !on
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(on)
}
const TASK: TaskInput = { title: 'Read', notes: '', project_id: null, category: null, tags: [], priority: 'normal', status: 'todo', start_on: null, due_on: null, completed_on: null }

async function device(copy = true) {
  const client = await createAuthClient(
    { url: 'https://project.supabase.test', key: 'sb_publishable_test' },
    {
      global: {
        fetch: async (input, init) => {
          const request = new Request(input, init)
          const lost = lose?.(request)
          const response = await server.handle(request)
          if (lost) throw new TypeError('Failed to fetch')
          return response
        },
      },
      auth: { autoRefreshToken: false, storageKey: `device-${clients.length}` },
    },
  )
  clients.push(client)
  check((await client.auth.signInWithPassword({ email: AMINA, password: PASSWORD })) as never)
  const offline = offlineOf(client) as Offline
  if (copy) await offline.turnOn()
  return { client, offline, tasks: createTasksApi(client, amina), fitness: createFitnessApi(client, amina) }
}
/** The connection is back and everything is sent. */
const back = async (offline: Offline) => {
  net(true)
  expect(await offline.comeBack()).toBe(true)
  expect(offline.read()).toMatchObject({ local: false, steps: 0 })
}

beforeAll(async () => {
  server = await createTestServer()
  amina = await server.addUser(AMINA, PASSWORD, 'Amina')
}, 60_000)
beforeEach(async () => {
  net(true)
  for (const table of ['subjects', 'tasks', 'projects', 'transactions', 'students', 'savings_goals', 'workouts', 'exercises', 'money_categories', 'tuition_payments', 'body_measurements', 'progress_photos'])
    await row(`delete from public.${table}`)
})
afterEach(async () => {
  lose = undefined
  troubles.full = false
  for (const client of clients.splice(0)) {
    offlineOf(client)?.dispose()
    await client.auth.dispose?.()
  }
  localStorage.clear()
  places.clear()
})

it('reads, adds, changes and deletes without a connection, and the account follows', async () => {
  const { offline, tasks } = await device()
  await tasks.addTasks([
    { ...TASK, title: 'Old' },
    { ...TASK, title: 'To delete' },
  ])
  await offline.copy()
  net(false)
  const before = await tasks.tasks()
  expect(before.map((task) => task.title).sort()).toEqual(['Old', 'To delete'])
  const project = await tasks.addProject({ name: 'Thesis', description: '', status: 'active', due_on: null } as never)
  const old = before.find((task) => task.title === 'Old')!
  await tasks.updateTask(old.id, { title: 'New name', project_id: project })
  await tasks.updateTask(old.id, { title: 'Newer name' })
  await tasks.removeTask(before.find((task) => task.title === 'To delete')!.id)
  await tasks.addTask({ ...TASK, title: 'Written offline' })
  const here = await tasks.tasks()
  expect(here.map((task) => task.title).sort()).toEqual(['Newer name', 'Written offline'])
  // Nothing has reached the account.
  expect((await row('select title from public.tasks order by 1')).map((one) => one.title)).toEqual(['Old', 'To delete'])
  expect(offline.read().steps).toBeGreaterThan(3)
  await back(offline)
  expect(await row('select title, project_id is not null as filed from public.tasks order by 1')).toEqual([
    { title: 'Newer name', filed: true },
    { title: 'Written offline', filed: false },
  ])
  expect((await tasks.tasks()).map((task) => task.id).sort()).toEqual(here.map((task) => task.id).sort())
  expect(offline.read().problems).toEqual([])
})

it('keeps what was done when the app is closed and opened again, encrypted', async () => {
  const first = await device()
  net(false)
  await first.tasks.addTask({ ...TASK, title: 'Secret plan' })
  const text = JSON.stringify([...places.entries()].map(([name, value]) => [name, value && typeof value === 'object' && 'data' in value ? new TextDecoder().decode((value as { data: ArrayBuffer }).data) : value]))
  expect(text).not.toContain('Secret plan')
  expect(JSON.stringify({ ...localStorage })).not.toContain('Secret plan')
  expect([...places.values()].filter((value) => value instanceof CryptoKey).every((key) => !(key as CryptoKey).extractable)).toBe(true)
  first.offline.dispose()
  // The same person, a new start, still no connection.
  net(true)
  const second = await device(false)
  net(false)
  expect((await second.tasks.tasks()).map((task) => task.title)).toEqual(['Secret plan'])
  await back(second.offline)
  expect(await row('select title from public.tasks')).toEqual([{ title: 'Secret plan' }])
})

it('answers reports, searches and calls that write several things', async () => {
  const { client, offline, fitness } = await device()
  net(false)
  const [squat] = await fitness.addExercises([{ name: 'Squat', muscle_group: null, kind: 'weight', notes: '' }] as never)
  const set = { reps: 5, weight_kg: 60, seconds: null, distance_m: null, rest_seconds: null }
  const id = await fitness.saveWorkout({
    id: null,
    plan_id: null,
    name: 'Legs',
    performed_on: '2026-12-28',
    minutes: 40,
    notes: '',
    completed: true,
    sets: [
      { exercise_id: squat!.id, ...set },
      { exercise_id: squat!.id, ...set, weight_kg: 70 },
    ],
  } as never)
  expect((await fitness.history())[0]).toMatchObject({ workout_id: id, sets: 2, top_weight_kg: 70 })
  check(await client.from('transactions').insert({ type: 'expense', amount: 120, currency: 'BDT', occurred_on: '2026-12-28', notes: 'Rickshaw' }))
  const totals = check(await client.rpc('money_totals', { from_day: '2026-12-01', to_day: '2026-12-31', by_month: true })) as { total: number }[]
  expect(totals).toMatchObject([{ total: 120 }])
  check(await client.from('money_counts').insert({ amount: 5000, currency: 'BDT', counted_on: '2026-12-28' }))
  check(await client.from('transactions').insert({ type: 'expense', amount: 80, currency: 'BDT', occurred_on: '2026-12-28', notes: 'Tea' }))
  const now = async () => check(await client.rpc('money_months', { to_day: '2026-12-31' })) as { closing: number }[]
  expect(await now()).toMatchObject([{ closing: 4920 }])
  expect(JSON.stringify(check(await client.rpc('search_everything', { words: 'rickshaw' })))).toContain('Rickshaw')
  await back(offline)
  expect(await now()).toMatchObject([{ closing: 4920 }])
  expect(await row('select weight_kg::float from public.workout_sets order by position')).toEqual([{ weight_kg: 60 }, { weight_kg: 70 }])
  expect((await fitness.workouts()).map((workout) => workout.id)).toEqual([id])
})

it('lets the server add what follows from a change, so nothing is there twice', async () => {
  const { client, offline } = await device()
  net(false)
  const { id: student } = check(await client.from('students').insert({ name: 'Rafi', currency: 'BDT' }).select('id').single()) as { id: string }
  check(await client.from('tuition_payments').insert({ student_id: student, amount: 3000, paid_on: '2026-12-28' }))
  // The income appears here at once.
  expect(check(await client.from('transactions').select('amount, notes'))).toEqual([{ amount: 3000, notes: 'Tuition: Rafi' }])
  // Goal with savings: deleting takes its parts along, in any order.
  const { id: goal } = check(await client.from('savings_goals').insert({ name: 'Laptop', target: 50000, currency: 'BDT' }).select('id').single()) as { id: string }
  check(await client.from('savings_entries').insert([{ savings_goal_id: goal, amount: 100, saved_on: '2026-12-01' }]))
  check(await client.from('savings_entries').insert([{ savings_goal_id: goal, amount: -60, saved_on: '2026-12-02' }]))
  await back(offline)
  expect(await row('select amount::float, notes from public.transactions')).toEqual([{ amount: 3000, notes: 'Tuition: Rafi' }])
  expect(await row('select count(*)::int n from public.savings_entries')).toEqual([{ n: 2 }])
  await offline.copy()
  net(false)
  check(await client.from('savings_goals').delete().eq('id', goal))
  check(await client.from('students').delete().eq('id', student))
  await back(offline)
  expect(await row('select (select count(*) from public.savings_entries)::int s, (select count(*) from public.transactions)::int t')).toEqual([{ s: 0, t: 0 }])
  expect(offline.read().problems).toEqual([])
})

it('counts a round of classes without a connection, and its fee is there once', async () => {
  const { client, offline } = await device()
  const { id: student } = check(await client.from('students').insert({ name: 'Rafi', monthly_fee: 900, fee_classes: 2, count_from: '2026-12-01' }).select('id').single()) as { id: string }
  await offline.copy()
  net(false)
  const tick = async (class_on: string) => void check(await client.from('attendance').upsert({ student_id: student, class_on, starts_at: null, status: 'present' }, { onConflict: 'user_id,student_id,class_on,starts_at' }))
  for (const day of ['2026-12-02', '2026-12-04', '2026-12-06']) await tick(day)
  const dues = async () => check(await client.from('tuition_due_status').select('due_on, outstanding, round'))
  const fee = { due_on: '2026-12-04', outstanding: 900, round: 1 }
  expect(await dues()).toEqual([fee])
  expect(check(await client.from('class_counts').select('taken, classes'))).toEqual([{ taken: 1, classes: 2 }])
  await back(offline)
  expect(await row('select due_on::text, round, amount::float from public.tuition_dues')).toEqual([{ due_on: '2026-12-04', round: 1, amount: 900 }])
  // Taken back without a connection too.
  await offline.copy()
  net(false)
  check(await client.from('attendance').delete().in('class_on', ['2026-12-04', '2026-12-06']))
  expect(await dues()).toEqual([])
  await back(offline)
  expect(await row('select 1 from public.tuition_dues')).toEqual([])
  expect(offline.read().problems).toEqual([])
})

it('refuses the same things as the server, with the same words', async () => {
  const { client, offline } = await device()
  net(false)
  expect((await client.from('tasks').insert({ title: ' ' })).error?.code).toBe('23514')
  const { id: goal } = check(await client.from('savings_goals').insert({ name: 'Trip', target: 10, currency: 'BDT' }).select('id').single()) as { id: string }
  expect((await client.from('savings_entries').insert({ savings_goal_id: goal, amount: -5, saved_on: '2026-12-02' })).error?.message).toBe('This goal does not have that much saved.')
  // A stranger's number changes nothing.
  expect((await client.from('tasks').insert({ title: 'x', user_id: '00000000-0000-4000-8000-00000000000a' })).error?.code).toBe('42501')
  expect(offline.read().steps).toBe(1)
})

it('joins changes of two devices, and asks when both changed the same', async () => {
  const phone = await device()
  const other = await device(false)
  await other.tasks.addTasks(['Same place', 'Different places', 'Deleted there', 'Deleted here'].map((title) => ({ ...TASK, title })))
  await phone.offline.copy()
  const id = Object.fromEntries((await phone.tasks.tasks()).map((task) => [task.title, task.id])) as Record<string, string>
  net(false)
  await phone.tasks.updateTask(id['Same place']!, { title: 'From the phone' })
  await phone.tasks.updateTask(id['Different places']!, { priority: 'high' })
  await phone.tasks.updateTask(id['Deleted there']!, { notes: 'Important' })
  await phone.tasks.removeTask(id['Deleted here']!)
  net(true)
  await row(`update public.tasks set title = 'From the web' where id = '${id['Same place']}'`)
  await row(`update public.tasks set due_on = '2027-01-05' where id = '${id['Different places']}'`)
  await row(`delete from public.tasks where id = '${id['Deleted there']}'`)
  await row(`update public.tasks set notes = 'Still needed' where id = '${id['Deleted here']}'`)
  await back(phone.offline)
  // Different places are joined; nothing else was overwritten or deleted.
  expect(await row('select title, priority, due_on::text, notes from public.tasks order by title')).toEqual([
    { title: 'Deleted here', priority: 'normal', due_on: null, notes: 'Still needed' },
    { title: 'Different places', priority: 'high', due_on: '2027-01-05', notes: '' },
    { title: 'From the web', priority: 'normal', due_on: null, notes: '' },
  ])
  const { problems } = phone.offline.read()
  expect(problems.map(({ kind, mine, theirs }) => ({ kind, mine, theirs }))).toEqual([
    { kind: 'changed', mine: { title: 'From the phone' }, theirs: { title: 'From the web' } },
    { kind: 'gone', mine: { notes: 'Important' }, theirs: {} },
    { kind: 'removed', mine: {}, theirs: { notes: 'Still needed' } },
  ])
  await phone.offline.settle(problems[0]!, 'mine')
  await phone.offline.settle(problems[1]!, 'mine')
  await phone.offline.settle(problems[2]!, 'theirs')
  expect(phone.offline.read().problems).toEqual([])
  expect(await row('select title, notes from public.tasks order by title')).toEqual([
    { title: 'Deleted here', notes: 'Still needed' },
    { title: 'Deleted there', notes: 'Important' },
    { title: 'Different places', notes: '' },
    { title: 'From the phone', notes: '' },
  ])
})

it('does nothing twice when only the answer was lost', async () => {
  const { client, offline, tasks } = await device()
  lose = (request) => request.method === 'POST' && request.url.includes('/tasks')
  await tasks.addTask({ ...TASK, title: 'Once' })
  expect(offline.read()).toMatchObject({ local: true, steps: 1 })
  // The first attempt to send it loses its answer too.
  expect(await offline.comeBack()).toBe(false)
  lose = undefined
  await back(offline)
  expect(await row('select title from public.tasks')).toEqual([{ title: 'Once' }])
  const [task] = await tasks.tasks()
  for (const work of [() => tasks.updateTask(task!.id, { title: 'Twice' }), () => tasks.removeTask(task!.id)]) {
    lose = (request) => ['PATCH', 'DELETE'].includes(request.method)
    await offline.copy()
    await work()
    lose = undefined
    await back(offline)
    expect(offline.read().problems).toEqual([])
  }
  expect(await row('select 1 from public.tasks')).toEqual([])
  // A call that writes several things is not repeated by itself.
  lose = (request) => request.url.includes('save_workout_plan')
  expect((await client.rpc('save_workout_plan', { plan: { name: 'A', notes: '', weekdays: [], exercises: [] } })).error?.message).toMatch(/fetch/i)
  expect(offline.read().steps).toBe(0)
})

it('goes on where it stopped when the connection breaks while sending', async () => {
  const { offline, tasks } = await device()
  net(false)
  for (const title of ['1', '2', '3', '4']) await tasks.addTask({ ...TASK, title })
  net(true)
  let sent = 0
  lose = (request) => request.method === 'POST' && request.url.includes('/tasks') && ++sent > 2
  expect(await offline.comeBack()).toBe(false)
  expect(offline.read()).toMatchObject({ local: true, steps: 2 })
  expect(await tasks.tasks()).toHaveLength(4)
  lose = undefined
  await back(offline)
  expect(await row('select title from public.tasks order by 1')).toEqual(['1', '2', '3', '4'].map((title) => ({ title })))
})

it('uses the entry the account already has instead of a second one', async () => {
  const phone = await device()
  net(false)
  const [same, other] = await phone.fitness.addExercises([
    { name: 'Squat', muscle_group: null, kind: 'weight', notes: '' },
    { name: 'Row', muscle_group: null, kind: 'weight', notes: 'mine' },
  ] as never)
  const set = { reps: 5, weight_kg: 60, seconds: null, distance_m: null, rest_seconds: null }
  await phone.fitness.saveWorkout({
    id: null,
    plan_id: null,
    name: 'Day',
    performed_on: '2026-12-28',
    minutes: null,
    notes: '',
    completed: true,
    sets: [
      { exercise_id: same!.id, ...set },
      { exercise_id: other!.id, ...set },
    ],
  } as never)
  net(true)
  await row(`insert into public.exercises (user_id, name, kind, notes) values ('${amina}', 'Squat', 'weight', ''), ('${amina}', 'Row', 'weight', 'theirs')`)
  await back(phone.offline)
  expect(await row('select e.name, e.notes from public.workout_sets s join public.exercises e on e.id = s.exercise_id order by s.position')).toEqual([
    { name: 'Squat', notes: '' },
    { name: 'Row', notes: 'theirs' },
  ])
  expect(phone.offline.read().problems).toMatchObject([{ kind: 'changed', mine: { notes: 'mine' }, theirs: { notes: 'theirs' } }])
})

it('shows and adds pictures and files without a connection', async () => {
  const { offline, fitness, tasks } = await device()
  await tasks.addTask(TASK)
  const [task] = await tasks.tasks()
  await tasks.addAttachment(task!.id, new File(['first file'], 'a.txt'))
  await offline.copy()
  net(false)
  const [file] = await tasks.attachments(task!.id)
  expect(await (await tasks.readAttachment(file!.path)).text()).toBe('first file')
  await fitness.addPhoto({ taken_on: '2026-12-28', pose: 'front', notes: '' } as never, new Blob(['picture']))
  const [photo] = await fitness.photos()
  expect(await (await tasks.readAttachment(photo!.path)).text()).toBe('picture')
  await tasks.removeAttachment(file!)
  expect(server.files.size).toBe(1)
  await back(offline)
  expect([...server.files.keys()]).toEqual([`attachments/${photo!.path}`])
  expect(new TextDecoder().decode(server.files.get(`attachments/${photo!.path}`)!.bytes)).toBe('picture')
  expect(await row('select count(*)::int n from public.task_attachments')).toEqual([{ n: 0 }])
  // A file that this device does not have is never called gone.
  net(false)
  await expect(tasks.readAttachment(`${amina}/unknown`)).rejects.toThrow('could not reach the server')
})

it('keeps the file of an entry that turned out to be still needed', async () => {
  const { offline, tasks } = await device()
  await tasks.addTask(TASK)
  const [task] = await tasks.tasks()
  await tasks.addAttachment(task!.id, new File(['x'], 'a.txt'))
  await offline.copy()
  net(false)
  await tasks.removeTask(task!.id)
  net(true)
  await row(`update public.tasks set notes = 'changed elsewhere'`)
  await back(offline)
  expect(offline.read().problems).toMatchObject([{ kind: 'removed' }])
  expect(server.files.size).toBe(1)
  await row('delete from public.tasks')
})

it('says so when the device is full, and does not pretend to have saved', async () => {
  const { offline, tasks } = await device()
  net(false)
  await tasks.addTask({ ...TASK, title: 'Kept' })
  troubles.full = true
  await expect(tasks.addTask({ ...TASK, title: 'Lost' })).rejects.toThrow('This device could not keep the change')
  troubles.full = false
  expect((await tasks.tasks()).map((task) => task.title)).toEqual(['Kept'])
  await back(offline)
  expect(await row('select title from public.tasks')).toEqual([{ title: 'Kept' }])
})

it('removes the copy when somebody signs out, but not what is still to be sent', async () => {
  const { client, offline, tasks } = await device()
  await tasks.addTask({ ...TASK, title: 'In the account' })
  await offline.copy()
  net(false)
  await tasks.addTask({ ...TASK, title: 'Not sent' })
  await offline.signedIn(undefined)
  expect([...places.keys()].map((name) => name.split('/')[0]).filter((place) => place === 'rows')).toEqual([])
  expect([...places.keys()].filter((name) => name.startsWith('steps/'))).toHaveLength(1)
  net(true)
  await offline.signedIn(amina)
  expect((await createTasksApi(client, amina).tasks()).map((task) => task.title).sort()).toEqual(['In the account', 'Not sent'])
  expect(await offline.turnOff()).toBe(true)
  expect(places.size).toBe(0)
})

it('changes nothing for people who did not turn it on', async () => {
  const { tasks } = await device(false)
  net(false)
  await expect(tasks.tasks()).rejects.toThrow('could not reach the server')
  expect(places.size).toBe(0)
})

it('keeps the order when the clock of the device is set back', async () => {
  const first = await device()
  net(false)
  const id = await first.tasks.addProject({ name: 'First', description: '', status: 'active', due_on: null } as never)
  first.offline.dispose()
  net(true)
  const second = await device(false)
  net(false)
  const now = Date.now()
  vi.spyOn(Date, 'now').mockReturnValue(now - 3 * 86_400_000)
  await second.tasks.updateProject(id, { name: 'Second' })
  vi.mocked(Date.now).mockRestore()
  await back(second.offline)
  expect(await row('select name from public.projects')).toEqual([{ name: 'Second' }])
  expect(second.offline.read().problems).toEqual([])
})

it('never sends what one person wrote as somebody else', async () => {
  const { client, offline, tasks } = await device()
  await server.addUser('karim@example.test', PASSWORD, 'Karim')
  net(false)
  await tasks.addTask({ ...TASK, title: 'By Amina' })
  net(true)
  offline.dispose()
  check((await client.auth.signInWithPassword({ email: 'karim@example.test', password: PASSWORD })) as never)
  await offline.comeBack()
  expect(await row('select 1 from public.tasks')).toEqual([])
  expect([...places.keys()].filter((name) => name.startsWith('steps/'))).toHaveLength(1)
  check((await client.auth.signInWithPassword({ email: AMINA, password: PASSWORD })) as never)
  await back(offline)
  expect(await row('select title from public.tasks')).toEqual([{ title: 'By Amina' }])
})
