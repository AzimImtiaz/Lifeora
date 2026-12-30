import { screen, waitFor, within } from '@testing-library/react'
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

it('starts without fitness and food, and asks the server nothing about them', async () => {
  const handle = vi.spyOn(server, 'handle')
  await openApp(server, '/', AMINA)
  await waitFor(async () => expect(within(await card('Today')).getAllByRole('listitem')).toHaveLength(1))
  expect(menu().getByRole('link', { name: 'Planner' })).toBeVisible()
  expect(menu().queryByRole('link', { name: /Fitness|Food/ })).not.toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: /Fitness|Food/ })).not.toBeInTheDocument()
  const week = within(await card('Last 7 days'))
  expect(await week.findByRole('rowheader', { name: 'Study time' })).toBeVisible()
  expect(week.queryByRole('rowheader', { name: /Workouts|Calories|Water/ })).not.toBeInTheDocument()
  expect(within(await card('Recent activity')).queryByText(/Leg/)).not.toBeInTheDocument()
  expect(handle.mock.calls.map(([request]) => new URL(request.url).pathname).filter((path) => /workout|meal/.test(path))).toEqual([])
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
})

it('searches only what is shown', async () => {
  await openApp(server, '/search?q=leg', AMINA)
  expect(await screen.findByText('Leg of the journey')).toBeVisible()
  expect(screen.queryByText(/Leg day|Leg plan|Leg of lamb/)).not.toBeInTheDocument()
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
