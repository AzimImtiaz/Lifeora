// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ALICE, BOB, createDatabase, type Database } from './database'

const day = '2026-12-27'
type Ids = Record<string, string>
/** One valid row for every table, in the order they depend on each other. */
const ROWS: Record<string, (ids: Ids) => Record<string, unknown>> = {
  subjects: () => ({ name: 'Circuits' }),
  chapters: (id) => ({ subject_id: id.subjects, title: 'Chapter 1' }),
  study_topics: (id) => ({ chapter_id: id.chapters, title: 'Topic 1' }),
  exams: (id) => ({ subject_id: id.subjects, title: 'Final', exam_at: `${day}T09:00:00Z` }),
  exam_chapters: (id) => ({ exam_id: id.exams, chapter_id: id.chapters }),
  study_plans: (id) => ({ subject_id: id.subjects, chapter_id: id.chapters, exam_id: id.exams, planned_on: day, minutes: 60 }),
  study_sessions: (id) => ({ subject_id: id.subjects, chapter_id: id.chapters, plan_id: id.study_plans, studied_on: day, minutes: 90 }),
  study_session_topics: (id) => ({ session_id: id.study_sessions, topic_id: id.study_topics }),
  study_timers: (id) => ({ subject_id: id.subjects, chapter_id: id.chapters, plan_id: id.study_plans, mode: 'stopwatch', started_at: `${day}T09:00:00Z` }),
  assignments: (id) => ({ subject_id: id.subjects, title: 'Lab report' }),
  research_sessions: () => ({ title: 'Review', worked_on: day, minutes: 30 }),
  students: () => ({ name: 'Student', monthly_fee: 5000 }),
  class_schedules: (id) => ({ student_id: id.students, weekday: 1, starts_at: '17:00', minutes: 60 }),
  attendance: (id) => ({ student_id: id.students, class_on: day, status: 'present' }),
  tuition_dues: (id) => ({ student_id: id.students, month: '2026-12-01', amount: 5000 }),
  tuition_payments: (id) => ({ student_id: id.students, amount: 2000, paid_on: day }),
  money_categories: () => ({ name: 'Internet', type: 'expense' }),
  subscriptions: (id) => ({ category_id: id.money_categories, name: 'Internet', amount: 800, billing_period: 'monthly' }),
  transactions: (id) => ({ category_id: id.money_categories, subscription_id: id.subscriptions, type: 'expense', amount: 800, occurred_on: day }),
  budgets: (id) => ({ category_id: id.money_categories, period: 'monthly', amount: 1000 }),
  savings_goals: () => ({ name: 'Laptop', target: 90000 }),
  savings_entries: (id) => ({ savings_goal_id: id.savings_goals, amount: 500, saved_on: day }),
  debts: () => ({ person: 'Friend', direction: 'i_owe', amount: 300, started_on: day }),
  debt_payments: (id) => ({ debt_id: id.debts, amount: 100, paid_on: day }),
  exercises: () => ({ name: 'Bench press' }),
  workout_plans: () => ({ name: 'Push', weekdays: '{1,4}' }),
  workout_plan_exercises: (id) => ({ plan_id: id.workout_plans, exercise_id: id.exercises, sets: 3, reps: 8 }),
  workouts: (id) => ({ plan_id: id.workout_plans, name: 'Push', performed_on: day }),
  workout_sets: (id) => ({ workout_id: id.workouts, exercise_id: id.exercises, reps: 8, weight_kg: 30 }),
  body_measurements: () => ({ measured_on: day, weight_kg: 64.5 }),
  progress_photos: (id) => ({ taken_on: day, path: `${id.user}/${crypto.randomUUID()}` }),
  foods: () => ({ name: 'Rice', calories: 130 }),
  planned_meals: (id) => ({ food_id: id.foods, planned_on: day, meal_type: 'lunch', name: 'Rice' }),
  meal_plans: () => ({ name: 'Simple week' }),
  meal_plan_items: (id) => ({ plan_id: id.meal_plans, food_id: id.foods, meal_type: 'lunch', name: 'Rice' }),
  meals: (id) => ({ food_id: id.foods, planned_id: id.planned_meals, eaten_on: day, calories: 700 }),
  water_logs: () => ({ drunk_on: day, amount_ml: 250 }),
  routines: () => ({ name: 'Morning' }),
  habits: (id) => ({ routine_id: id.routines, name: 'Read' }),
  habit_logs: (id) => ({ habit_id: id.habits, done_on: day }),
  daily_checkins: () => ({ day, sleep_hours: 7.5 }),
  projects: () => ({ name: 'Thesis' }),
  tasks: (id) => ({ project_id: id.projects, title: 'Draft', status: 'done', completed_on: day }),
  subtasks: (id) => ({ task_id: id.tasks, title: 'Outline' }),
  project_milestones: (id) => ({ project_id: id.projects, title: 'First draft', due_on: day }),
  task_attachments: (id) => ({ task_id: id.tasks, name: 'notes.pdf', path: `${id.user}/${crypto.randomUUID()}`, size_bytes: 10 }),
  tracker_categories: () => ({ name: 'Books' }),
  trackers: (id) => ({ category_id: id.tracker_categories, name: 'Reading' }),
  tracker_fields: (id) => ({ tracker_id: id.trackers, label: 'Pages', type: 'number' }),
  tracker_records: (id) => ({ tracker_id: id.trackers, recorded_on: day, data: { [String(id.tracker_fields)]: 20 } }),
  goals: (id) => ({ title: 'Read more', module: 'tracker', tracker_id: id.trackers, tracker_field_id: id.tracker_fields, exercise_id: id.exercises, target: 100 }),
  goal_progress: (id) => ({ goal_id: id.goals, recorded_on: day, amount: 10 }),
  dashboard_widgets: () => ({ widget: 'tasks' }),
}
const TABLES = Object.keys(ROWS)
const VIEWS = ['chapter_progress', 'daily_metrics', 'exam_status', 'exercise_history', 'money_history', 'monthly_money', 'nutrition_days', 'planned_meal_status', 'savings_status', 'student_balances', 'study_history', 'tuition_due_status', 'tuition_income']

let database: Database
const alice: Ids = { user: ALICE }
const bob: Ids = { user: BOB }
beforeAll(async () => {
  database = await createDatabase()
  for (const [table, row] of Object.entries(ROWS)) {
    alice[table] = await database.insert(ALICE, table, row(alice))
    bob[table] = await database.insert(BOB, table, row(bob))
  }
}, 60_000)
afterAll(() => database?.db.close())

const count = async (user: string | null, table: string, where = 'true') =>
  database.as(user, async (tx) => (await tx.query(`select 1 from public.${table} where ${where}`)).rows.length)

describe('the whole schema', () => {
  it('has a test row for every table and view', async () => {
    const { rows } = await database.db.query<{ name: string; kind: string }>(
      `select relname as name, relkind as kind from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'v', 'm', 'p')`,
    )
    expect(rows.filter((r) => r.kind !== 'v').map((r) => r.name).sort()).toEqual([...TABLES, 'profiles'].sort())
    expect(rows.filter((r) => r.kind === 'v').map((r) => r.name).sort()).toEqual(VIEWS)
  })

  it('has row-level security on every table and gives visitors no rights at all', async () => {
    const { rows } = await database.db.query(`
      select relname from pg_class where relnamespace = 'public'::regnamespace and (
        (relkind = 'r' and not relrowsecurity)
        or (relkind in ('r', 'v') and has_table_privilege('anon', oid, 'select, insert, update, delete, truncate, references, trigger'))
        or (relkind in ('r', 'v') and has_table_privilege('authenticated', oid, 'truncate, references, trigger')))`)
    expect(rows).toEqual([])
  })

  it('exposes no elevated function to users', async () => {
    const { rows } = await database.db.query(`
      select proname from pg_proc where pronamespace in ('public'::regnamespace, 'private'::regnamespace) and prosecdef
        and (has_function_privilege('anon', oid, 'execute') or has_function_privilege('authenticated', oid, 'execute'))`)
    expect(rows).toEqual([])
  })

  it('includes the owner in every reference between user tables', async () => {
    const { rows } = await database.db.query(`
      select conrelid::regclass::text as source from pg_constraint c
      where contype = 'f' and connamespace = 'public'::regnamespace and confrelid <> 'auth.users'::regclass
        and not exists (select 1 from pg_attribute a where a.attrelid = c.conrelid and a.attnum = any (c.conkey) and a.attname = 'user_id')`)
    expect(rows).toEqual([])
  })

  it('has an index behind every reference', async () => {
    const { rows } = await database.db.query(`
      select conrelid::regclass::text as source, conname from pg_constraint c
      where contype = 'f' and connamespace = 'public'::regnamespace and not exists (
        select 1 from pg_index i where i.indrelid = c.conrelid
          and (i.indkey::int2[])[0:cardinality(c.conkey) - 1] @> c.conkey)
      order by 1`)
    // user_id alone is always covered; this lists references that would need a full scan.
    expect(rows).toEqual([])
  })
})

describe.each(TABLES)('%s', (table) => {
  it('shows each user only their own rows', async () => {
    expect(await count(ALICE, table, `id = '${alice[table]}'`)).toBe(1)
    expect(await count(ALICE, table, `user_id <> '${ALICE}'`)).toBe(0)
    expect(await count(ALICE, table, `id = '${bob[table]}'`)).toBe(0)
  })

  it("blocks changing or deleting another user's row", async () => {
    await database.as(ALICE, async (tx) => {
      expect((await tx.query(`update public.${table} set updated_at = now() where id = $1`, [bob[table]])).affectedRows).toBe(0)
      expect((await tx.query(`delete from public.${table} where id = $1`, [bob[table]])).affectedRows).toBe(0)
    })
    expect(await count(BOB, table, `id = '${bob[table]}'`)).toBe(1)
  })

  it('blocks creating a row for, or giving a row to, another user', async () => {
    // An empty tracker record gets past the field check, which would otherwise reject it first.
    const row = { ...ROWS[table]?.(bob), ...(table === 'tracker_records' && { data: {} }), user_id: BOB }
    await expect(database.insert(ALICE, table, row)).rejects.toThrow(/row-level security/)
    await expect(database.as(ALICE, (tx) => tx.query(`update public.${table} set user_id = $1`, [BOB]))).rejects.toThrow(/row-level security|foreign key/)
  })

  it('is closed to visitors', async () => {
    await expect(count(null, table)).rejects.toThrow(/permission denied/)
  })

  const parents = Object.entries(ROWS[table]?.(Object.fromEntries(TABLES.map((name) => [name, `ref:${name}`]))) ?? {}).filter(
    ([, value]) => typeof value === 'string' && value.startsWith('ref:'),
  )
  it.each(parents)("cannot use another user's row as its %s", async (column, reference) => {
    const parent = String(reference).slice(4)
    // Trackers check their record's fields first, so an empty record isolates the reference itself.
    // A planned meal is eaten once, so using it again would be refused before the other references are checked.
    const row = { ...ROWS[table]?.(alice), ...(table === 'tracker_records' && { data: {} }), ...(table === 'meals' && { planned_id: null }), [column]: bob[parent] }
    // A user has one timer, so a second one would be refused before its references are checked.
    if (table === 'study_timers') await database.db.query('delete from public.study_timers where user_id = $1', [ALICE])
    await expect(database.insert(ALICE, table, row)).rejects.toThrow(/foreign key/)
  })
})

describe('profiles', () => {
  it('exist for old and new accounts', async () => {
    const { rows } = await database.db.query('select user_id, display_name from public.profiles order by 1')
    expect(rows).toEqual([
      { user_id: ALICE, display_name: null },
      { user_id: BOB, display_name: 'Bob' },
    ])
  })

  it('can be edited only by their owner, and not created or deleted by hand', async () => {
    await database.as(ALICE, async (tx) => {
      expect((await tx.query(`update public.profiles set display_name = 'Alice'`)).affectedRows).toBe(1)
    })
    const { rows } = await database.db.query(`select display_name from public.profiles where user_id = $1`, [BOB])
    expect(rows).toEqual([{ display_name: 'Bob' }])
    await expect(database.as(ALICE, (tx) => tx.query('delete from public.profiles'))).rejects.toThrow(/permission denied/)
    await expect(database.as(ALICE, (tx) => tx.query('insert into public.profiles (user_id) values ($1)', [ALICE]))).rejects.toThrow(/permission denied/)
    await expect(count(null, 'profiles')).rejects.toThrow(/permission denied/)
  })
})

it.each(VIEWS)('%s shows only your own totals and is closed to visitors', async (view) => {
  const { rows } = await database.as(ALICE, (tx) => tx.query<{ user_id: string }>(`select distinct user_id from public.${view}`))
  expect(rows).toEqual([{ user_id: ALICE }])
  await expect(count(null, view)).rejects.toThrow(/permission denied/)
})

it('charges monthly fees only for the signed-in user', async () => {
  const charge = (user: string | null) => database.as(user, async (tx) => (await tx.query<{ n: number }>("select public.charge_monthly_fees('2027-01-15') as n")).rows[0]?.n)
  expect(await charge(ALICE)).toBe(1)
  expect(await charge(ALICE)).toBe(0)
  const { rows } = await database.db.query("select user_id, due_on::text from public.tuition_dues where month = '2027-01-01'")
  expect(rows).toEqual([{ user_id: ALICE, due_on: '2027-01-10' }])
  await expect(charge(null)).rejects.toThrow(/permission denied/)
})

it('has functions that never save to, or read from, another account', async () => {
  const call = (user: string | null, sql: string) => database.as(user, async (tx) => (await tx.query<Record<string, unknown>>(sql)).rows)
  const session = JSON.stringify({ studied_on: day, minutes: 5 })
  await expect(call(ALICE, `select public.save_study_session('${session}', array['${bob.study_topics}']::uuid[], false)`)).rejects.toThrow(/foreign key/)
  await expect(call(ALICE, `select public.save_study_session('${JSON.stringify({ id: bob.study_sessions, studied_on: day, minutes: 5 })}', '{}', false)`)).rejects.toThrow(/no longer exists/)
  await expect(call(ALICE, `select public.save_exam('${JSON.stringify({ id: bob.exams, title: 'Mine', exam_at: day })}', '{}')`)).rejects.toThrow(/no longer exists/)
  await database.db.query('delete from public.study_timers where user_id = $1', [ALICE])
  await database.insert(ALICE, 'study_timers', { mode: 'stopwatch', started_at: `${day}T09:00:00Z` })
  await call(ALICE, `select public.save_study_session('${session}', '{}', true)`)
  await expect(call(ALICE, `select public.save_study_session('${session}', '{}', true)`)).rejects.toThrow(/already saved/)
  expect(await count(BOB, 'study_timers')).toBe(1)
  expect(await call(ALICE, `select subject_id from public.study_totals('${day}', '${day}') where subject_id = '${bob.subjects}'`)).toEqual([])
  for (const sql of [`select public.save_study_session('{}', '{}', false)`, `select public.save_exam('{}', '{}')`, `select * from public.study_totals('${day}', '${day}')`]) {
    await expect(call(null, sql)).rejects.toThrow(/permission denied/)
  }
})

it("keeps each user's files in their own private folder", async () => {
  const add = (user: string | null, name: string, bucket = 'attachments') => database.as(user, (tx) => tx.query('insert into storage.objects (bucket_id, name) values ($1, $2)', [bucket, name]))
  const names = async (user: string) => (await database.as(user, (tx) => tx.query('select name from storage.objects'))).rows
  await add(ALICE, `${ALICE}/a.pdf`)
  await add(BOB, `${BOB}/b.pdf`)
  expect(await names(ALICE)).toEqual([{ name: `${ALICE}/a.pdf` }])
  for (const name of [`${BOB}/x.pdf`, 'x.pdf', `x/${ALICE}/x.pdf`]) await expect(add(ALICE, name)).rejects.toThrow(/row-level security/)
  await expect(add(null, `${ALICE}/x.pdf`)).rejects.toThrow(/row-level security/)
  await database.as(ALICE, async (tx) => {
    expect((await tx.query(`delete from storage.objects where name = '${BOB}/b.pdf'`)).affectedRows).toBe(0)
    expect((await tx.query('update storage.objects set name = name')).affectedRows).toBe(0)
  })
  expect((await database.db.query('select public, file_size_limit::int from storage.buckets')).rows).toEqual([{ public: false, file_size_limit: 10485760 }])
  // A record cannot point into someone else's folder.
  await expect(database.insert(ALICE, 'task_attachments', { task_id: alice.tasks, name: 'x', path: `${BOB}/b.pdf`, size_bytes: 1 })).rejects.toThrow(/check constraint/)
})

it("removes everything a user owns with their account, and nobody else's data", async () => {
  await database.db.query('delete from auth.users where id = $1', [ALICE])
  for (const table of [...TABLES, 'profiles']) {
    const { rows } = await database.db.query(`select distinct user_id from public.${table}`)
    expect(rows, table).toEqual([{ user_id: BOB }])
  }
})
