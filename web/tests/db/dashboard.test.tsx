import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { CLASSIC_KEY } from '../../src/data/classic'
import { card, closeApps, openApp, press, PASSWORD } from './app'
import { createTestServer, type TestServer } from './server'

const AMINA = 'amina@example.test'
const RAFI = 'rafi@example.test'
const TODAY = '2026-12-27'
const TABLES = ['study_sessions', 'study_plans', 'exams', 'assignments', 'subjects', 'transactions', 'budgets', 'money_categories', 'tasks', 'workouts', 'workout_plans', 'body_measurements', 'goals', 'meals', 'planned_meals', 'water_logs', 'attendance', 'tuition_payments', 'tuition_dues', 'class_schedules', 'students']
let server: TestServer
let amina: string
let rafi: string

beforeAll(async () => {
  server = await createTestServer()
  amina = await server.addUser(AMINA, PASSWORD, 'Amina')
  rafi = await server.addUser(RAFI, PASSWORD, 'Rafi')
}, 30_000)
beforeEach(async () => {
  // A Sunday, the first day of the week in a new profile.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 27, 13) })
  await server.database.db.exec(TABLES.map((table) => `delete from public.${table};`).join(''))
})
afterEach(async () => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  server.auth.state.offline = false
  await closeApps()
})

const add = (table: string, values: Record<string, unknown>, user = amina) => server.database.insert(user, table, values)
const at = (hour: number, days = 0) => new Date(2026, 11, 27 + days, hour).toISOString()
const figure = async (name: string | RegExp, label: string) => (await within(await card(name)).findByText(label, { selector: 'dt' })).nextSibling?.textContent
const items = async (name: string) => {
  const box = await card(name)
  await waitFor(() => expect(within(box).queryByRole('status')).not.toBeInTheDocument())
  return within(box).queryAllByRole('listitem').map((item) => item.textContent)
}
const meter = async (name: string | RegExp, label: string) => (await within(await card(name)).findByRole('meter', { name: label })).getAttribute('aria-valuetext')

/** One day with something from every module. */
async function fill(user = amina) {
  const put = (table: string, values: Record<string, unknown>) => add(table, values, user)
  const subject = await put('subjects', { name: 'Circuits' })
  await put('study_sessions', { subject_id: subject, studied_on: TODAY, minutes: 60 })
  await put('study_sessions', { subject_id: subject, studied_on: '2026-12-26', minutes: 30 })
  await put('study_plans', { title: 'Revise filters', subject_id: subject, planned_on: TODAY, starts_at: '15:00', ends_at: '17:00', minutes: 120 })
  await put('exams', { title: 'Midterm', exam_at: at(10, 3) })
  await put('assignments', { title: 'Lab report', due_at: at(18) })
  await put('assignments', { title: 'Old sheet', due_at: at(18, -2) })
  const food = await put('money_categories', { name: 'Groceries', type: 'expense' })
  await put('transactions', { type: 'income', amount: 5000, currency: 'BDT', occurred_on: '2026-12-02' })
  await put('transactions', { type: 'expense', category_id: food, amount: 1200.5, currency: 'BDT', occurred_on: TODAY, notes: 'Market' })
  await put('transactions', { type: 'expense', amount: 20, currency: 'USD', occurred_on: '2026-12-03' })
  await put('transactions', { type: 'expense', amount: 999, currency: 'BDT', occurred_on: '2026-11-30' })
  await put('budgets', { category_id: food, period: 'monthly', amount: 1000, currency: 'BDT' })
  await put('tasks', { title: 'Late form', due_on: '2026-12-20' })
  await put('tasks', { title: 'Send email', due_on: TODAY })
  await put('tasks', { title: 'Far away', due_on: '2027-02-01' })
  await put('tasks', { title: 'Packed bag', status: 'done', completed_on: '2026-12-26' })
  const plan = await put('workout_plans', { name: 'Push day', weekdays: '{0}' })
  await put('workouts', { plan_id: plan, name: 'Push day', performed_on: TODAY, minutes: 45 })
  await put('workouts', { name: 'Skipped', performed_on: TODAY, minutes: 45, completed: false })
  await put('body_measurements', { measured_on: '2026-12-20', weight_kg: 64.5 })
  await put('goals', { title: 'Train', module: 'fitness', metric: 'weekly_workouts', target: 3, period: 'weekly' })
  await put('goals', { title: 'Calories', module: 'food', metric: 'calories', target: 2000, period: 'daily' })
  await put('meals', { eaten_on: TODAY, name: 'Rice', meal_type: 'lunch', calories: 500 })
  await put('planned_meals', { planned_on: TODAY, name: 'Soup', meal_type: 'dinner' })
  await put('water_logs', { drunk_on: TODAY, amount_ml: 750 })
  const student = await put('students', { name: 'Nadia', monthly_fee: 3000, currency: 'BDT' })
  await put('class_schedules', { student_id: student, weekday: 0, starts_at: '09:30', minutes: 60 })
  await put('attendance', { student_id: student, class_on: TODAY, starts_at: '09:30', status: 'present' })
  await put('tuition_dues', { student_id: student, month: '2026-12-01', amount: 3000, due_on: '2026-12-10' })
}

it('shows real figures from every module', async () => {
  await fill()
  await openApp(server, '/', AMINA)

  expect(await figure('Study', 'Today')).toBe('1 h')
  expect(await figure('Study', 'This week')).toBe('1 h')
  expect(await figure('Study', 'Current streak')).toBe('2 days')
  expect(await figure('Study', 'Assignments due')).toBe('2, 1 overdue')
  expect(await meter('Study', "Today's plan")).toBe('1 h of 2 h')
  expect(within(await card('Study')).getByText('Next exam: Midterm, in 3 days')).toBeVisible()

  // Currencies stay apart, and last month is not counted.
  expect(await figure('Money in December', 'Income')).toMatch(/^৳5,000$/)
  expect(await figure('Money in December', 'Expenses')).toMatch(/৳1,200\.50?.*20/)
  expect(await meter('Money in December', 'Groceries, monthly')).toMatch(/^Over by ৳200\.50?$/)

  expect(await figure('Tasks', 'Overdue')).toBe('1')
  expect(await figure('Tasks', 'Due today')).toBe('1')
  expect((await items('Tasks')).join()).toMatch(/Late form.*Send email/)
  expect((await items('Tasks')).join()).not.toMatch(/Far away|Packed bag/)

  expect(await figure('Fitness', 'This week')).toBe('1 workout')
  expect(await figure('Fitness', 'Time')).toBe('45 min')
  expect(await figure('Fitness', 'Body weight')).toBe('64.5 kg')
  expect(await meter('Fitness', 'Weekly goal')).toBe('1 of 3 workouts')

  expect(await meter('Food and water', 'Calories')).toMatch(/^500 kcal of 2,000 kcal/)
  expect(within(await card('Food and water')).getByText('0 of 1 planned meal eaten.')).toBeVisible()

  expect(await figure('Tuition', 'Unpaid, all months')).toMatch(/^৳3,000$/)
  expect(await figure('Tuition', 'Overdue fees')).toBe('1')
  expect(await figure('Tuition', 'Active students')).toBe('1')
})

it('lists the whole day in order of time, then everything without a time', async () => {
  await fill()
  await openApp(server, '/', AMINA)
  const list = await items('Today')
  expect(list.map((text) => /Nadia|Revise filters|Lab report|Send email|Push day|Soup/.exec(text ?? '')?.[0])).toEqual(['Nadia', 'Revise filters', 'Lab report', 'Send email', 'Push day', 'Soup'])
  expect(list[0]).toMatch(/Class, present.*Done.*09:30/)
  expect(list[1]).not.toMatch(/Done/)
  expect(list[4]).toMatch(/Planned workout.*Done/)
})

it('joins the latest entries and the last 7 days of all modules', async () => {
  await fill()
  await openApp(server, '/', AMINA)
  const activity = (await items('Recent activity')).join('\n')
  for (const text of ['Circuits', 'Market', 'Push day', 'Rice', 'Packed bag']) expect(activity).toContain(text)
  expect(activity).not.toContain('Skipped')
  const table = await within(await card('Last 7 days')).findByRole('table')
  const row = (name: string) => within(within(table).getByRole('rowheader', { name }).closest('tr') as HTMLElement).getAllByRole('cell').map((cell) => cell.textContent)
  expect(within(table).getAllByRole('columnheader')).toHaveLength(8)
  expect(row('Study time').slice(-2)).toEqual(['30 min', '1 h'])
  expect(row('Tasks completed').slice(-2)).toEqual(['1', '0'])
  expect(row('Workouts').slice(-2)).toEqual(['0', '1'])
  expect(row('Calories').slice(-2)).toEqual(['None', '500 kcal'])
  expect(row('Water').at(-1)).toMatch(/750/)
})

it('completes a task from the dashboard', async () => {
  await add('tasks', { title: 'Send email', due_on: TODAY })
  await openApp(server, '/', AMINA)
  await press('Complete Send email')
  expect(await screen.findByText('Nothing is due in the next 7 days.')).toBeVisible()
  expect((await items('Recent activity')).join()).toMatch(/Send email.*Task completed/)
  expect((await server.database.db.query(`select status, completed_on::text from public.tasks`)).rows).toEqual([{ status: 'done', completed_on: TODAY }])
})

it('invents nothing for a new account and never shows the data of someone else', async () => {
  await fill(rafi)
  const { container } = await openApp(server, '/', AMINA)
  expect(await screen.findByText('Nothing is planned or due today.')).toBeVisible()
  expect(await screen.findByText('No activity yet.')).toBeVisible()
  expect(await figure('Study', 'Today')).toBe('0 min')
  expect(await figure('Fitness', 'Body weight')).toBe('Not recorded')
  for (const link of ['Set a budget', 'Set daily targets', 'Add your first student', 'Log your first workout']) expect(await screen.findByRole('link', { name: link })).toBeVisible()
  expect(screen.queryByRole('meter')).not.toBeInTheDocument()
  expect(container.textContent).not.toMatch(/Nadia|Midterm|Market|Late form|Push day|64\.5/)
})

it('keeps the other modules when one cannot be read, and tries only that one again', async () => {
  await fill()
  const real = server.handle.bind(server)
  let broken = true
  const calls: string[] = []
  vi.spyOn(server, 'handle').mockImplementation((request) => {
    calls.push(request.url)
    return broken && request.url.includes('/workout_plans') ? Promise.resolve(Response.json({ message: 'secret detail' }, { status: 400 })) : real(request)
  })
  await openApp(server, '/', AMINA)
  const fitness = await card('Fitness')
  expect(await within(fitness).findByRole('alert')).toHaveTextContent('That did not work')
  expect(document.body.textContent).not.toContain('secret detail')
  expect(await figure('Tuition', 'Active students')).toBe('1')
  expect((await items('Today')).join()).toContain('Nadia')
  expect(within(await card('Today')).getByText(/may be incomplete/)).toBeVisible()
  broken = false
  await waitFor(async () => expect(within(await card('Last 7 days')).getByRole('table')).toBeVisible())
  calls.length = 0
  await press('Try again', fitness)
  expect(await figure('Fitness', 'This week')).toBe('1 workout')
  expect(calls.some((url) => url.includes('/students'))).toBe(false)
  expect(screen.queryByText(/may be incomplete/)).not.toBeInTheDocument()
})

it('keeps entries from the classic app viewable on their own page', async () => {
  localStorage.setItem(CLASSIC_KEY, JSON.stringify({ tasks: [{ title: 'Classic chore' }] }))
  await openApp(server, '/', AMINA)
  await screen.findByText('No activity yet.')
  expect(screen.queryByText('Classic chore')).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('link', { name: 'View them' }))
  expect(await screen.findByText('Classic chore')).toBeVisible()
})

it('offers visitors a way to sign in', async () => {
  await openApp(server, '/')
  expect(await screen.findByRole('heading', { name: 'Nothing recorded yet' })).toBeVisible()
  expect(within(screen.getByRole('main')).getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login')
})
