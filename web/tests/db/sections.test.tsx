import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { loadComing, textFor } from '../../src/reminders/plan'
import { isShown, showSection } from '../../src/sections'
import { card, closeApps, openApp, PASSWORD, visit } from './app'
import { createTestServer, type TestServer } from './server'

const AMINA = 'amina@example.test'
let server: TestServer

beforeAll(async () => {
  server = await createTestServer()
  const amina = await server.addUser(AMINA, PASSWORD, 'Amina')
  await server.database.insert(amina, 'workouts', { name: 'Leg day', performed_on: '2026-12-30', completed: true })
  await server.database.insert(amina, 'workout_plans', { name: 'Leg plan', weekdays: '{3}' })
  await server.database.insert(amina, 'meals', { name: 'Leg of lamb', eaten_on: '2026-12-30', meal_type: 'lunch' })
  await server.database.insert(amina, 'trackers', { name: 'Leg pain' })
  await server.database.insert(amina, 'tasks', { title: 'Leg of the journey', due_on: '2026-12-30' })
}, 30_000)
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 30, 13) })
  // As on a new phone.
  localStorage.clear()
})
afterEach(async () => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  await closeApps()
})
const menu = () => within(screen.getByRole('navigation', { name: 'Main' }))

it('starts with Islamic, Study and Money first, without fitness, food and trackers, and asks the server nothing about them', async () => {
  const handle = vi.spyOn(server, 'handle')
  await openApp(server, '/', AMINA)
  await waitFor(async () => expect(within(await card('Today')).getAllByRole('listitem')).toHaveLength(1))
  expect(menu().getByRole('link', { name: 'Planner' })).toBeVisible()
  expect(names('Quick')).toEqual(['Dashboard', 'Islamic', 'Study', 'Money'])
  expect(menu().queryByRole('link', { name: /Fitness|Food|Trackers/ })).not.toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: /Fitness|Food|Trackers/ })).not.toBeInTheDocument()
  const week = within(await card('Last 7 days'))
  expect(await week.findByRole('rowheader', { name: 'Study time' })).toBeVisible()
  expect(week.queryByRole('rowheader', { name: /Workouts|Calories|Water/ })).not.toBeInTheDocument()
  expect(within(await card('Recent activity')).queryByText(/Leg/)).not.toBeInTheDocument()
  expect(handle.mock.calls.map(([request]) => new URL(request.url).pathname).filter((path) => /workout|meal|tracker/.test(path))).toEqual([])
})

it('comes back with every entry when turned on, and goes again', async () => {
  const { router } = await openApp(server, '/settings', AMINA)
  await userEvent.click(await screen.findByRole('checkbox', { name: /^Fitness/ }))
  expect(menu().getByRole('link', { name: 'Fitness' })).toBeVisible()
  expect(menu().queryByRole('link', { name: 'Food' })).not.toBeInTheDocument()
  await visit(router, '/')
  expect(await within(await card('Fitness')).findByText(/Last workout: Leg day/)).toBeVisible()
  await visit(router, '/settings')
  await userEvent.click(await screen.findByRole('checkbox', { name: /^Food/ }))
  await userEvent.click(screen.getByRole('checkbox', { name: /^Fitness/ }))
  expect(menu().getByRole('link', { name: 'Food' })).toBeVisible()
  expect(menu().queryByRole('link', { name: 'Fitness' })).not.toBeInTheDocument()
  expect([isShown('fitness'), isShown('food'), isShown('study')]).toEqual([false, true, true])
  await userEvent.click(screen.getByRole('checkbox', { name: /^Trackers/ }))
  expect(menu().getByRole('link', { name: 'Trackers' })).toBeVisible()
  await visit(router, '/')
  expect(await within(await card('Trackers')).findByText('Leg pain')).toBeVisible()
})

it('searches only what is shown', async () => {
  await openApp(server, '/search?q=leg', AMINA)
  expect(await screen.findByText('Leg of the journey')).toBeVisible()
  expect(screen.queryByText(/Leg day|Leg plan|Leg of lamb|Leg pain/)).not.toBeInTheDocument()
  await closeApps()
  showSection('food', true)
  await openApp(server, '/search?q=lamb', AMINA)
  expect(await screen.findByText('Leg of lamb')).toBeVisible()
})

it('leaves planned workouts out of the daily reminder', async () => {
  const { client } = await openApp(server, '/', AMINA)
  const id = (await client.auth.getUser()).data.user?.id ?? ''
  const text = async () => textFor(await loadComing(client, id, (['tasks', 'fitness'] as const).filter(isShown), '2026-12-30'), '2026-12-30', '2026-12-30')
  expect(await text()).toBe('1 task due')
  showSection('fitness', true)
  expect(await text()).toBe('1 task due, 1 workout')
})

const names = (nav: string) =>
  within(screen.getByRole('navigation', { name: nav, hidden: true }))
    .getAllByRole('link', { hidden: true })
    .map((link) => link.textContent.trim().replace(/\s*\d.*/, ''))
const heads = () => screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)

it('follows the chosen order in the menu, the bottom bar and the dashboard', async () => {
  showSection('trackers', true)
  const { router } = await openApp(server, '/settings', AMINA)
  const order = () => screen.getAllByRole('button', { name: /^Move .* up$/ }).map((button) => button.getAttribute('aria-label')?.slice(5, -3))
  await screen.findByRole('heading', { name: 'Order of sections' })
  expect(order()).toEqual(['Islamic', 'Study', 'Money', 'Tasks', 'Planner', 'Tuition', 'Trackers'])
  expect(names('Quick')).toEqual(['Dashboard', 'Islamic', 'Study', 'Money'])
  expect(screen.getByRole('button', { name: 'Move Islamic up' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Move Trackers down' })).toBeDisabled()

  // Fitness and Food are off and between these two, and are stepped over.
  await userEvent.click(screen.getByRole('button', { name: 'Move Tuition up' }))
  expect(order()).toEqual(['Islamic', 'Study', 'Money', 'Tasks', 'Tuition', 'Planner', 'Trackers'])
  expect(screen.getByText('Tuition is now number 5 of 7')).toBeInTheDocument()
  await waitFor(() => expect(screen.getByRole('button', { name: 'Move Tuition up' })).toHaveFocus())
  await userEvent.click(screen.getByRole('button', { name: 'Move Tuition up' }))
  await userEvent.click(screen.getByRole('button', { name: 'Move Study down' }))
  expect(names('Quick')).toEqual(['Dashboard', 'Islamic', 'Money', 'Study'])
  expect(names('Main').slice(2, 9)).toEqual(['Islamic', 'Money', 'Study', 'Tuition', 'Tasks', 'Planner', 'Trackers'])

  await visit(router, '/')
  await card('Tuition')
  expect(heads()).toEqual(['Today', 'Prayers', 'Money in December', 'Bills and debts', 'Study', 'Tuition', 'Tasks', 'Trackers', 'Recent activity', 'Last 7 days'])
  const kept = localStorage.getItem('lifeora-order') ?? ''
  cleanup()
  await closeApps()

  // The next start reads what was written down, and it can be undone.
  localStorage.setItem('lifeora-order', kept)
  await openApp(server, '/settings', AMINA)
  expect(names('Quick')).toEqual(['Dashboard', 'Islamic', 'Money', 'Study'])
  await userEvent.click(await screen.findByRole('button', { name: 'Back to the usual order' }))
  expect(names('Quick')).toEqual(['Dashboard', 'Islamic', 'Study', 'Money'])
  expect(screen.queryByRole('button', { name: 'Back to the usual order' })).not.toBeInTheDocument()
})

it('copes with a saved order that is old or damaged', async () => {
  showSection('trackers', true)
  localStorage.setItem('lifeora-order', 'trackers,habits,trackers,,money')
  await openApp(server, '/settings', AMINA)
  expect(names('Main').slice(2, 9)).toEqual(['Trackers', 'Money', 'Islamic', 'Study', 'Tasks', 'Planner', 'Tuition'])
})

it('keeps what somebody chose before, also when everything is off', async () => {
  localStorage.setItem('lifeora-sections', '')
  localStorage.setItem('lifeora-order', 'money,study,tasks,planner,fitness,food,tuition,trackers')
  await openApp(server, '/', AMINA)
  expect(names('Quick')).toEqual(['Dashboard', 'Money', 'Study', 'Tasks'])
  expect(menu().queryByRole('link', { name: 'Islamic' })).not.toBeInTheDocument()
})

it('can leave out tuition, and keeps it for everybody who never chose', async () => {
  localStorage.setItem('lifeora-sections', 'fitness')
  expect(isShown('tuition')).toBe(true)
  const { client, router } = await openApp(server, '/settings', AMINA)
  const user = (await client.auth.getUser()).data.user?.id ?? ''
  const student = await server.database.insert(user, 'students', { name: 'Rafi' })
  await server.database.insert(user, 'class_schedules', { student_id: student, weekday: 3, starts_at: '17:00', minutes: 60 })
  await visit(router, '/')
  expect(await within(await card('Today')).findByText('Rafi')).toBeVisible()
  await visit(router, '/planner')
  expect(await screen.findByText('Rafi')).toBeVisible()

  await visit(router, '/settings')
  await userEvent.click(await screen.findByRole('checkbox', { name: /^Tuition/ }))
  expect(menu().queryByRole('link', { name: 'Tuition' })).not.toBeInTheDocument()
  expect(isShown('fitness')).toBe(true)
  const handle = vi.spyOn(server, 'handle')
  await visit(router, '/')
  expect(await within(await card('Today')).findByText('Leg of the journey')).toBeVisible()
  await visit(router, '/planner')
  expect(await screen.findByText('Leg of the journey')).toBeVisible()
  expect(screen.queryByText('Rafi')).not.toBeInTheDocument()
  expect(handle.mock.calls.map(([request]) => new URL(request.url).pathname).filter((path) => /students|class_schedules|attendance|tuition/.test(path))).toEqual([])

  // Nothing was deleted.
  await visit(router, '/settings')
  await userEvent.click(await screen.findByRole('checkbox', { name: /^Tuition/ }))
  await visit(router, '/tuition/students')
  expect(await screen.findByText('Rafi')).toBeVisible()
}, 20_000)
