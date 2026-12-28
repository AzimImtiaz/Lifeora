import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { renewReminders } from '../../src/reminders/phone'
import { saveReminders, TOPICS, type Topic } from '../../src/reminders/settings'
import { closeApps, openApp, PASSWORD, press } from './app'
import { createTestServer, type TestServer } from './server'

interface Sent {
  id: number
  body: string
  schedule?: { on: { month: number; day: number; hour: number; minute: number } }
}
const phone = vi.hoisted(() => ({ pending: new Map<number, unknown>(), permission: 'granted', asked: 0 }))
vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: {
    checkPermissions: () => Promise.resolve({ display: phone.permission }),
    requestPermissions: () => Promise.resolve({ display: (phone.asked++, phone.permission === 'prompt' ? (phone.permission = 'granted') : phone.permission) }),
    createChannel: () => Promise.resolve(),
    cancel: ({ notifications }: { notifications: { id: number }[] }) => Promise.resolve(notifications.forEach(({ id }) => phone.pending.delete(id))),
    schedule: ({ notifications }: { notifications: { id: number }[] }) => Promise.resolve(notifications.forEach((one) => phone.pending.set(one.id, one))),
  },
}))
// The real module talks to a phone. Everything else in it stays.
vi.mock('../../src/native', async (load) => ({ ...(await load<object>()), isNative: () => true }))

const EMAIL = 'amina@example.test'
const ALL = Object.keys(TOPICS) as Topic[]
let server: TestServer
let user = ''
const add = (table: string, row: Record<string, unknown>) => server.database.insert(user, table, row)
const planned = () => [...phone.pending.values()] as Sent[]
const on = (day: number, month = 11) => planned().filter((one) => one.schedule?.on.day === day && one.schedule.on.month === month).map((one) => one.body)

beforeAll(async () => {
  server = await createTestServer()
  user = await server.addUser(EMAIL, PASSWORD, 'Amina')
}, 60_000)
afterAll(() => server?.database.db.close())
beforeEach(async () => {
  phone.pending.clear()
  phone.permission = 'granted'
  phone.asked = 0
  // A Sunday, at seven in the morning.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 27, 7) })
  for (const table of ['tasks', 'study_plans', 'students', 'workout_plans']) await server.database.db.query(`delete from public.${table}`)
})
afterEach(async () => {
  await closeApps()
  vi.useRealTimers()
})

const settings = (change = {}) => ({ on: true, time: '08:00', topics: ALL, always: false, ...change })
async function client() {
  const view = await openApp(server, '/settings', EMAIL)
  return view.client
}

it('plans one reminder a day from what is due, in numbers and without titles', async () => {
  await add('tasks', { title: 'Secret plan', due_on: '2026-12-27' })
  await add('tasks', { title: 'Secret trip', due_on: '2026-12-29' })
  await add('study_plans', { planned_on: '2026-12-28', minutes: 30 })
  const student = await add('students', { name: 'Rafi', monthly_fee: 100 })
  await add('class_schedules', { student_id: student, weekday: 2, starts_at: '17:00', minutes: 60 })
  await add('workout_plans', { name: 'Push', weekdays: '{1}' })
  const connection = await client()
  saveReminders(user, settings())
  await renewReminders(connection, user)
  expect(on(27)).toEqual(['Today: 1 task due.'])
  expect(on(28)).toEqual(['Today: 1 overdue task, 1 study item, 1 workout.'])
  expect(on(29)).toEqual(['Today: 1 task due, 1 overdue task, 1 class.'])
  expect(planned()[0]?.schedule?.on).toMatchObject({ month: 11, day: 27, hour: 8, minute: 0 })
  expect(JSON.stringify(planned())).not.toMatch(/Secret|Rafi|Push/)
  expect(planned()).toHaveLength(30)
  // Planning again replaces every day instead of adding to it.
  await Promise.all([renewReminders(connection, user), renewReminders(connection, user)])
  expect(planned()).toHaveLength(30)
  // Only the chosen topics count.
  saveReminders(user, settings({ topics: ['study'] }))
  await renewReminders(connection, user)
  expect(planned().map((one) => one.body)).toEqual(['Today: 1 study item.'])
})

it('never sends two on one day, whatever time is chosen later', async () => {
  const connection = await client()
  saveReminders(user, settings({ always: true }))
  await renewReminders(connection, user)
  expect(on(27)).toHaveLength(1)
  // Nine o'clock: the one of eight has come.
  vi.setSystemTime(new Date(2026, 11, 27, 9))
  for (const time of ['20:00', '21:00']) {
    saveReminders(user, settings({ always: true, time }))
    await renewReminders(connection, user)
    expect(on(27)).toEqual([])
    expect(on(28)).toEqual(['Nothing is planned for today. Open LIFEORA to plan your day.'])
  }
  // The next day it comes at the new time.
  vi.setSystemTime(new Date(2026, 11, 28, 9))
  await renewReminders(connection, user)
  expect(on(28)).toHaveLength(1)
})

it('is switched on and off in Settings, asks for permission, and is still there next time', async () => {
  phone.permission = 'prompt'
  const view = await openApp(server, '/settings/daily-reminder', EMAIL)
  await userEvent.click(await screen.findByLabelText('Remind me every day'))
  fireEvent.change(screen.getByLabelText('Time'), { target: { value: '06:30' } })
  await press('Save')
  expect(await screen.findByText('Saved. The reminder comes every day at 06:30.')).toBeVisible()
  expect(phone.asked).toBe(1)
  expect(planned()[0]).toMatchObject({ schedule: { on: { day: 28, hour: 6, minute: 30 } } })
  await press('Send a test notification')
  await waitFor(() => expect(planned().some((one) => one.body === 'Reminders work on this phone.')).toBe(true))
  view.unmount()
  const again = await openApp(server, '/settings/daily-reminder', EMAIL)
  expect(await screen.findByLabelText('Remind me every day')).toBeChecked()
  expect(screen.getByLabelText('Time')).toHaveValue('06:30')
  await userEvent.click(screen.getByLabelText('Remind me every day'))
  await press('Save')
  expect(await screen.findByText('The daily reminder is off.')).toBeVisible()
  expect(planned().filter((one) => one.schedule)).toEqual([])
  again.unmount()
})

it('explains blocked notifications and stays off', async () => {
  phone.permission = 'denied'
  await openApp(server, '/settings/daily-reminder', EMAIL)
  await userEvent.click(await screen.findByLabelText('Remind me every day'))
  await press('Save')
  expect(await screen.findByText(/^Notifications for LIFEORA are blocked/)).toBeVisible()
  expect(planned()).toEqual([])
})

it('keeps the earlier plan when the entries cannot be read, and removes it on signing out', async () => {
  const connection = await client()
  saveReminders(user, settings({ always: true }))
  await renewReminders(connection, user)
  server.auth.state.offline = true
  await expect(renewReminders(connection, user)).rejects.toThrow()
  server.auth.state.offline = false
  expect(planned()).toHaveLength(30)
  await act(() => connection.auth.signOut({ scope: 'local' }))
  await waitFor(() => expect(planned()).toEqual([]))
})
