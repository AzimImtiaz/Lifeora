// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ALICE, createDatabase, type Database } from './database'

const day = '2026-12-27'
let database: Database
beforeAll(async () => {
  database = await createDatabase()
}, 60_000)
afterAll(() => database?.db.close())

const add = (table: string, values: Record<string, unknown>) => database.insert(ALICE, table, values)
const query = async (sql: string, params: unknown[] = []) => (await database.as(ALICE, (tx) => tx.query(sql, params))).rows

describe('custom trackers', () => {
  let tracker: string
  const field: Record<string, string> = {}
  const record = (data: Record<string, unknown>) => add('tracker_records', { tracker_id: tracker, recorded_on: day, data: { [String(field.text)]: 'Book', ...data } })

  beforeAll(async () => {
    tracker = await add('trackers', { name: 'Reading' })
    for (const type of ['text', 'long_text', 'number', 'currency', 'date', 'time', 'checkbox', 'dropdown']) {
      field[type] = await add('tracker_fields', {
        tracker_id: tracker,
        label: type,
        type,
        required: type === 'text',
        ...(type === 'dropdown' && { options: JSON.stringify(['Reading', 'Done']) }),
      })
    }
  })

  it.each([
    ['long_text', 'Notes', 5],
    ['number', 12.345, '12'],
    ['currency', 99.5, 1.005],
    ['date', '2026-12-27', '2026-02-31'],
    ['time', '23:59', '24:00'],
    ['checkbox', false, 'yes'],
    ['dropdown', 'Done', 'Lost'],
  ])('checks %s values', async (type, good, bad) => {
    await expect(record({ [String(field[type])]: good })).resolves.toBeTruthy()
    await expect(record({ [String(field[type])]: bad })).rejects.toThrow(/does not match its type/)
  })

  it('requires required fields and refuses unknown ones', async () => {
    await expect(record({ [String(field.text)]: '' })).rejects.toThrow('text is required')
    await expect(record({ other: 1 })).rejects.toThrow(/not part of this tracker/)
  })

  it('keeps history when a field is renamed, archived or loses an option', async () => {
    const id = await record({ [String(field.dropdown)]: 'Reading' })
    await query(`update public.tracker_fields set label = 'Status', options = '["Done"]' where id = $1`, [field.dropdown])
    await query(`update public.tracker_fields set archived = true where id = $1`, [field.number])
    await query(`update public.tracker_records set recorded_on = '2026-12-26' where id = $1`, [id])
    const [row] = (await query('select data from public.tracker_records where id = $1', [id])) as { data: Record<string, unknown> }[]
    expect(row?.data[String(field.dropdown)]).toBe('Reading')
    await expect(record({ [String(field.dropdown)]: 'Reading' })).rejects.toThrow(/does not match/)
  })

  it('does not let a field change type', async () => {
    await expect(query(`update public.tracker_fields set type = 'text' where id = $1`, [field.number])).rejects.toThrow(/cannot change its type/)
  })

  it.each([['[]'], ['["a", ""]'], ['["a", 1]'], ['[["a"]]'], ['"a"']])('refuses dropdown options %s', async (options) => {
    await expect(add('tracker_fields', { tracker_id: tracker, label: 'x', type: 'dropdown', options })).rejects.toThrow(/tracker_field_options/)
  })

  it('needs an interval for custom frequency only', async () => {
    await expect(add('trackers', { name: 'x', frequency: 'custom' })).rejects.toThrow(/check constraint/)
    await expect(add('trackers', { name: 'x', frequency: 'custom', every_days: 3 })).resolves.toBeTruthy()
  })

  it('deletes its fields and records with it', async () => {
    await query('delete from public.trackers where id = $1', [tracker])
    expect(await query('select 1 from public.tracker_records')).toEqual([])
    expect(await query('select 1 from public.tracker_fields')).toEqual([])
  })
})

describe('money', () => {
  it('stores exact amounts and refuses zero, negative and unknown types', async () => {
    const t = (values: object) => add('transactions', { type: 'expense', amount: 1, occurred_on: day, ...values })
    await t({ amount: '0.10' })
    await t({ amount: '0.20' })
    await t({ type: 'income', amount: 5, currency: 'USD' })
    expect(await query('select currency, income, expenses, net from public.monthly_money order by currency')).toEqual([
      { currency: 'BDT', income: '0', expenses: '0.30', net: '-0.30' },
      { currency: 'USD', income: '5.00', expenses: '0', net: '5.00' },
    ])
    await expect(t({ amount: 0 })).rejects.toThrow(/check constraint/)
    await expect(t({ amount: -1 })).rejects.toThrow(/check constraint/)
    await expect(t({ type: 'gift' })).rejects.toThrow(/check constraint/)
    await expect(t({ currency: 'taka' })).rejects.toThrow(/check constraint/)
  })

  it('allows one overall budget per period', async () => {
    await add('budgets', { period: 'monthly', amount: 100 })
    await expect(add('budgets', { period: 'monthly', amount: 200 })).rejects.toThrow(/duplicate key/)
  })

  it('counts a tuition payment as income once, and tracks what is still due', async () => {
    const student = await add('students', { name: 'Student' })
    await add('tuition_dues', { student_id: student, month: '2026-11-01', amount: 3000 })
    await add('tuition_dues', { student_id: student, month: '2026-12-01', amount: 3000 })
    const payment = await add('tuition_payments', { student_id: student, amount: 4000, paid_on: day })
    const income = () => query('select type, amount, occurred_on::text, notes from public.transactions where tuition_payment_id = $1', [payment])
    expect(await income()).toEqual([{ type: 'income', amount: '4000.00', occurred_on: day, notes: 'Tuition: Student' }])
    await expect(add('transactions', { type: 'income', amount: 4000, occurred_on: day, tuition_payment_id: payment })).rejects.toThrow(/duplicate key/)
    expect(await query('select month::text, paid, outstanding from public.tuition_due_status order by month')).toEqual([
      { month: '2026-11-01', paid: '3000.00', outstanding: '0.00' },
      { month: '2026-12-01', paid: '1000.00', outstanding: '2000.00' },
    ])
    expect(await query('select month::text, received, payments::int from public.tuition_income')).toEqual([{ month: '2026-12-01', received: '4000.00', payments: 1 }])
    expect(await query('select charged, paid, outstanding from public.student_balances')).toEqual([{ charged: '6000.00', paid: '4000.00', outstanding: '2000.00' }])
    await expect(add('tuition_dues', { student_id: student, month: '2026-12-15', amount: 1 })).rejects.toThrow(/check constraint/)
    await expect(query("update public.students set currency = 'USD' where id = $1", [student])).rejects.toThrow(/currency cannot change/)
    await query("update public.tuition_payments set amount = 4500, paid_on = '2026-12-28' where id = $1", [payment])
    expect(await income()).toMatchObject([{ amount: '4500.00', occurred_on: '2026-12-28' }])
    await query('delete from public.tuition_payments where id = $1', [payment])
    expect(await income()).toEqual([])
  })

  it('charges only active students who have a fee and have joined', async () => {
    const base = { monthly_fee: 100, currency: 'USD' }
    await add('students', { ...base, name: 'Yes', joined_on: '2026-03-31', fee_due_day: 5 })
    await add('students', { ...base, name: 'Left', active: false })
    await add('students', { ...base, name: 'Later', joined_on: '2026-04-01' })
    await add('students', { name: 'No fee' })
    expect(await query("select public.charge_monthly_fees('2026-03-20') as added")).toEqual([{ added: 1 }])
    expect(await query("select due_on::text, amount from public.tuition_dues where month = '2026-03-01'")).toEqual([{ due_on: '2026-03-05', amount: '100.00' }])
  })
})

describe('a fee for a number of classes', () => {
  const held = (student: string, days: string[]) => Promise.all(days.map((class_on) => add('attendance', { student_id: student, class_on, status: 'present' })))
  const fees = async (student: string) =>
    (await query('select month::text, due_on::text, amount::float, round, classes from public.tuition_dues where student_id = $1 order by round', [student])) as { month: string; due_on: string; amount: number; round: number; classes: number }[]
  const taken = async (student: string) => ((await query('select taken from public.class_counts where student_id = $1', [student])) as { taken: number }[])[0]?.taken
  const pupil = (values = {}) => add('students', { name: 'Pupil', monthly_fee: 900, fee_classes: 3, count_from: '2026-05-01', ...values })

  it('adds the fee when the last class is taken, and takes it back with the class', async () => {
    const id = await pupil()
    await held(id, ['2026-04-30', '2026-05-02', '2026-05-04'])
    await add('attendance', { student_id: id, class_on: '2026-05-05', status: 'cancelled' })
    await add('attendance', { student_id: id, class_on: '2026-05-06', status: 'cancelled' })
    expect([await fees(id), await taken(id)]).toEqual([[], 2])
    await held(id, ['2026-05-07'])
    const first = { month: '2026-05-01', due_on: '2026-05-07', amount: 900, round: 1, classes: 3 }
    expect([await fees(id), await taken(id)]).toEqual([[first], 0])
    // A class the student cancels counts too. One that the teacher cancels, or that is taken back, does not.
    await query("update public.attendance set status = 'absent' where student_id = $1 and class_on = '2026-05-07'", [id])
    expect([await fees(id), await taken(id)]).toEqual([[first], 0])
    await query("update public.attendance set status = 'cancelled' where student_id = $1 and class_on = '2026-05-07'", [id])
    expect([await fees(id), await taken(id)]).toEqual([[], 2])
    await query("update public.attendance set status = 'present' where student_id = $1 and class_on = '2026-05-07'", [id])
    await query("delete from public.attendance where student_id = $1 and class_on = '2026-05-07'", [id])
    expect([await fees(id), await taken(id)]).toEqual([[], 2])
  })

  it('keeps two rounds of one month apart, moves a date with a forgotten class, and pays the oldest first', async () => {
    const id = await pupil()
    await held(id, ['2026-05-02', '2026-05-04', '2026-05-06', '2026-05-08', '2026-05-10', '2026-05-12', '2026-05-14'])
    expect((await fees(id)).map((fee) => fee.due_on)).toEqual(['2026-05-06', '2026-05-12'])
    await held(id, ['2026-05-03'])
    expect((await fees(id)).map((fee) => fee.due_on)).toEqual(['2026-05-04', '2026-05-10'])
    await add('tuition_payments', { student_id: id, amount: 1000, paid_on: '2026-05-13' })
    expect(await query('select round, paid::float, outstanding::float from public.tuition_due_status where student_id = $1 order by round', [id])).toEqual([
      { round: 1, paid: 900, outstanding: 0 },
      { round: 2, paid: 100, outstanding: 800 },
    ])
  })

  it('does not change the fee of a completed round when the fee or the start changes', async () => {
    const id = await pupil()
    await held(id, ['2026-05-02', '2026-05-04', '2026-05-06', '2026-06-02'])
    await query('update public.students set monthly_fee = 1200 where id = $1', [id])
    await query("update public.students set count_from = '2026-06-01', classes_before = 1, fee_classes = 2 where id = $1", [id])
    expect((await fees(id)).map(({ due_on, amount, round, classes }) => [due_on, amount, round, classes])).toEqual([
      ['2026-05-06', 900, 1, 3],
      ['2026-06-02', 1200, 2, 2],
    ])
    await query('update public.students set fee_classes = null where id = $1', [id])
    expect(await fees(id)).toHaveLength(2)
    expect(await taken(id)).toBeUndefined()
  })

  it('is not charged by the month too, and needs a sensible start', async () => {
    const id = await pupil()
    await query("select public.charge_monthly_fees('2026-05-20')")
    expect(await fees(id)).toEqual([])
    await expect(pupil({ count_from: null })).rejects.toThrow(/check constraint/)
    await expect(pupil({ classes_before: 3 })).rejects.toThrow(/check constraint/)
    await query('delete from public.students where id = $1', [id])
  })
})

describe('other modules', () => {
  it('keeps study history when a subject is deleted', async () => {
    const subject = await add('subjects', { name: 'Circuits' })
    const chapter = await add('chapters', { subject_id: subject, title: 'One' })
    await add('study_sessions', { subject_id: subject, chapter_id: chapter, studied_on: day, minutes: 45 })
    await add('study_sessions', { studied_on: day, minutes: 30 })
    await query('delete from public.subjects where id = $1', [subject])
    expect(await query('select subject_id, chapter_id, minutes from public.study_sessions order by minutes')).toEqual([
      { subject_id: null, chapter_id: null, minutes: 30 },
      { subject_id: null, chapter_id: null, minutes: 45 },
    ])
    expect(await query(`select amount from public.daily_metrics where metric = 'study_minutes'`)).toEqual([{ amount: '75' }])
  })

  it('protects exercises that have history', async () => {
    const exercise = await add('exercises', { name: 'Squat' })
    const workout = await add('workouts', { name: 'Legs', performed_on: day })
    await add('workout_sets', { workout_id: workout, exercise_id: exercise, reps: 5 })
    await expect(query('delete from public.exercises where id = $1', [exercise])).rejects.toThrow(/foreign key/)
  })

  it('logs a habit once per day', async () => {
    const habit = await add('habits', { name: 'Read' })
    await add('habit_logs', { habit_id: habit, done_on: day })
    await expect(add('habit_logs', { habit_id: habit, done_on: day })).rejects.toThrow(/duplicate key/)
    await expect(add('habits', { name: 'x', weekdays: '{7}' })).rejects.toThrow(/check constraint/)
  })

  it('refuses blank names and maintains timestamps itself', async () => {
    await expect(add('tasks', { title: '   ' })).rejects.toThrow(/check constraint/)
    const id = await add('tasks', { title: 'Real' })
    await query(`update public.tasks set created_at = '2000-01-01', updated_at = '2000-01-01' where id = $1`, [id])
    expect(await query('select 1 from public.tasks where id = $1 and created_at > now() - interval \'1 hour\' and updated_at >= created_at', [id])).toHaveLength(1)
  })

  it('never lets sign-up metadata block an account', async () => {
    for (const [index, name] of ['   ', 'x'.repeat(5000), 7, null].entries()) {
      await database.db.query('insert into auth.users (id, raw_user_meta_data) values ($1, $2)', [`00000000-0000-4000-8000-0000000001${index}0`, JSON.stringify({ display_name: name })])
    }
    const { rows } = await database.db.query('select char_length(display_name) as length from public.profiles order by user_id')
    expect(rows.map((row) => (row as { length: number | null }).length)).toEqual([null, 'Bob'.length, null, 80, 1, null])
  })
})
