import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { card, closeApps, openApp, press, submit, PASSWORD } from './app'
import { createTestServer, type TestServer } from './server'

const AMINA = 'amina@example.test'
const RAFI = 'rafi@example.test'
const TABLES = ['goals', 'tasks', 'projects', 'exams', 'assignments', 'study_plans', 'subscriptions', 'debts', 'attendance', 'class_schedules', 'students']
let server: TestServer
let amina: string

beforeAll(async () => {
  server = await createTestServer()
  amina = await server.addUser(AMINA, PASSWORD, 'Amina')
  await server.addUser(RAFI, PASSWORD, 'Rafi')
}, 30_000)
beforeEach(async () => {
  // A Wednesday. The week starts on Sunday, 27 December, and ends in the next year.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 30, 13) })
  await server.database.db.exec(TABLES.map((table) => `delete from public.${table};`).join(''))
})
afterEach(async () => {
  vi.useRealTimers()
  await closeApps()
})

const add = (table: string, values: Record<string, unknown>) => server.database.insert(amina, table, values)
const goal = (title: string, view: string, starts_on: string, ends_on: string, status = 'active') => add('goals', { title, module: 'general', metric: `plan_${view}`, target: 1, starts_on, ends_on, status })
const lines = async (name: string | RegExp) =>
  within(await card(name))
    .queryAllByRole('listitem')
    .map((item) => item.textContent)
const rows = async () => (await server.database.db.query<{ title: string; status: string; starts_on: string }>('select title, status, starts_on::text from public.goals order by title')).rows

it('sets, finishes, renames and deletes a goal of the week', async () => {
  await openApp(server, '/planner', AMINA)
  expect(await screen.findByRole('heading', { name: '27 Dec to 2 Jan 2027' })).toBeVisible()
  await press('Add goal', await card('Goals'))
  await press('Save goal', await screen.findByRole('dialog'))
  expect(await screen.findByText('Enter a goal.')).toBeVisible()
  await submit('Goal for this week', { Goal: 'Finish chapter 4' }, 'Save goal')
  await press('Done: Finish chapter 4')
  expect(await screen.findByText('1 of 1 done')).toBeVisible()
  expect(await rows()).toEqual([{ title: 'Finish chapter 4', status: 'achieved', starts_on: '2026-12-27' }])
  await press('Edit goal: Finish chapter 4')
  await submit('Edit goal', { Goal: 'Finish chapter 5' }, 'Save goal')
  expect(await screen.findByText('Finish chapter 5')).toBeVisible()
  await press('Delete goal: Finish chapter 5')
  await press('Delete goal', await screen.findByRole('dialog'))
  expect(await screen.findByText(/No goals for this week yet/)).toBeVisible()
  expect(await rows()).toEqual([])
})

it.each([
  ['week', '27 Dec to 2 Jan 2027', '2026-12-27', '2027-01-02'],
  ['month', 'December 2026', '2026-12-01', '2026-12-31'],
  ['quarter', 'October to December 2026', '2026-10-01', '2026-12-31'],
  ['year', '2026', '2026-01-01', '2026-12-31'],
])('keeps a goal of the %s in its own period', async (view, title, from, to) => {
  await openApp(server, `/planner?view=${view}`, AMINA)
  expect(await screen.findByRole('heading', { level: 2, name: title })).toBeVisible()
  await press('Add goal', await card('Goals'))
  await submit(`Goal for this ${view}`, { Goal: 'Save money' }, 'Save goal')
  expect(await screen.findByText('0 of 1 done')).toBeVisible()
  const saved = (await server.database.db.query('select module, metric, starts_on::text, ends_on::text from public.goals')).rows
  expect(saved).toEqual([{ module: 'general', metric: `plan_${view}`, starts_on: from, ends_on: to }])
  await press(`Next ${view}`)
  expect(await screen.findByText(new RegExp(`No goals for this ${view} yet`))).toBeVisible()
  // A period that has not come does not ask about the one before it.
  expect(screen.queryByRole('button', { name: /Move to/ })).not.toBeInTheDocument()
  await press('Today')
  expect(await screen.findByText('Save money')).toBeVisible()
})

it('offers to move what was not finished last week', async () => {
  await goal('Old and open', 'week', '2026-12-20', '2026-12-26')
  await goal('Old and done', 'week', '2026-12-20', '2026-12-26', 'achieved')
  await goal('Much older', 'week', '2026-12-13', '2026-12-19')
  await goal('Of the month', 'month', '2026-12-01', '2026-12-31')
  await openApp(server, '/planner', AMINA)
  expect(await screen.findByText(/1 goal of last week is not finished/)).toBeVisible()
  await press('Move to this week')
  expect(await lines('Goals')).toEqual(['Old and open'])
  await waitFor(() => expect(screen.queryByText(/is not finished/)).not.toBeInTheDocument())
  expect((await rows()).map((row) => row.starts_on)).toEqual(['2026-12-13', '2026-12-01', '2026-12-20', '2026-12-27'])
})

it('shows a week day by day, with everything that has a date', async () => {
  await add('tasks', { title: 'Send form', due_on: '2026-12-30' })
  await add('tasks', { title: 'Next year', due_on: '2027-01-03' })
  await add('exams', { title: 'Midterm', exam_at: new Date(2027, 0, 1, 10).toISOString() })
  await add('study_plans', { title: 'Revise', planned_on: '2026-12-30', starts_at: '09:00', ends_at: '10:00', minutes: 60 })
  const student = await add('students', { name: 'Nadia', monthly_fee: 1000, currency: 'BDT' })
  await add('class_schedules', { student_id: student, weekday: 3, starts_at: '17:00', minutes: 60 })
  await add('subscriptions', { name: 'Internet', amount: 500, currency: 'BDT', billing_period: 'monthly', next_due_on: '2026-12-31' })
  await openApp(server, '/planner', AMINA)
  expect(await lines('Wednesday 30 December')).toEqual(['ReviseStudy plan, 1 h09:00', 'NadiaClass17:00', 'Send formTask'])
  expect(await lines('Thursday 31 December')).toEqual([expect.stringContaining('Internet')])
  expect(await lines('Friday 1 January')).toEqual(['MidtermExam10:00'])
  expect(screen.queryByText('Next year')).not.toBeInTheDocument()

  await press('Done: Send form')
  await waitFor(() => expect(screen.getByRole('button', { name: 'Done: Send form' })).toHaveAttribute('aria-pressed', 'true'))
  expect((await server.database.db.query("select status, completed_on::text from public.tasks where title = 'Send form'")).rows).toEqual([{ status: 'done', completed_on: '2026-12-30' }])
  await press('Done: Send form')
  await waitFor(() => expect(screen.getByRole('button', { name: 'Done: Send form' })).toHaveAttribute('aria-pressed', 'false'))

  await press('Add task on Thursday 31 December')
  await submit('Add task', { Title: 'Call home' }, 'Save task')
  expect(await screen.findByText('Call home')).toBeVisible()
  expect(await lines('Thursday 31 December')).toHaveLength(2)
})

it('sums up the weeks, months and quarters inside a longer period', async () => {
  await goal('A', 'week', '2026-12-27', '2027-01-02', 'achieved')
  await goal('B', 'week', '2026-12-27', '2027-01-02')
  await goal('C', 'month', '2026-12-01', '2026-12-31')
  await goal('D', 'quarter', '2026-10-01', '2026-12-31', 'achieved')
  await add('tasks', { title: 'Send form', due_on: '2026-12-30' })
  await add('tasks', { title: 'Buy pens', due_on: '2026-12-02', status: 'done', completed_on: '2026-12-02' })
  await add('exams', { title: 'Midterm', exam_at: new Date(2026, 11, 28, 10).toISOString() })
  await openApp(server, '/planner?view=month', AMINA)
  const weeks = await lines('Weeks')
  expect(weeks).toHaveLength(5)
  expect(weeks.at(-1)).toBe('27 Dec to 2 Jan1 of 2 goals done, 1 task, 1 examNow')
  expect(weeks[0]).toBe('29 Nov to 5 Dec1 task')
  // What is done is only counted.
  expect(await lines('Dates')).toEqual([expect.stringContaining('Midterm'), expect.stringContaining('Send form')])
  expect(within(await card('Dates')).getByText('1 already done')).toBeVisible()

  await userEvent.click(screen.getByRole('button', { name: 'Quarter' }))
  expect(await lines('Months')).toEqual(['OctoberNothing planned yet', 'NovemberNothing planned yet', 'December0 of 1 goal done, 2 tasks, 1 examNow'])
  // Tasks are only counted here, so a long list cannot hide the exam.
  expect(await lines('Important dates')).toEqual([expect.stringContaining('Midterm')])

  await userEvent.click(screen.getByRole('button', { name: 'Year' }))
  expect((await lines('Quarters')).at(-1)).toBe('October to December1 of 1 goal done, 2 tasks, 1 examNow')
  await userEvent.click(screen.getByRole('link', { name: 'October to December' }))
  expect(await screen.findByRole('heading', { name: 'October to December 2026' })).toBeVisible()
})

it('keeps the goals of each person apart, and out of Fitness', async () => {
  await goal('Private plan', 'week', '2026-12-27', '2027-01-02')
  await openApp(server, '/planner', RAFI)
  expect(await screen.findByText(/No goals for this week yet/)).toBeVisible()
  await closeApps()
  localStorage.clear()
  await openApp(server, '/fitness/goals', AMINA)
  expect(await screen.findByText('No active goals')).toBeVisible()
})
