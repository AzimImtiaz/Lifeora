import type { SupabaseClient } from '@supabase/supabase-js'
import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { addOrWait, clearWaiting, readWaiting, sendWaiting } from '../../src/lib/waiting'
import { card, closeApps, dialog, openApp, PASSWORD, press, visit } from './app'
import { createTestServer, type TestServer } from './server'

const AMINA = 'amina@example.test'
const KARIM = 'karim@example.test'
let server: TestServer
let amina = ''
let karim = ''
const rows = async (text: string) => (await server.database.db.query<Record<string, unknown>>(text)).rows
const TASK = { title: 'Written offline', notes: '', priority: 'normal', status: 'todo', due_on: null }
const offline = (value: boolean) => {
  server.auth.state.offline = value
}
const connect = () => {
  offline(false)
  act(() => void window.dispatchEvent(new Event('online')))
}

beforeAll(async () => {
  server = await createTestServer()
  amina = await server.addUser(AMINA, PASSWORD, 'Amina')
  karim = await server.addUser(KARIM, PASSWORD, 'Karim')
}, 60_000)
beforeEach(async () => {
  for (const table of ['tasks', 'study_plans', 'study_sessions', 'transactions', 'water_logs']) await rows(`delete from public.${table}`)
})
afterEach(async () => {
  offline(false)
  vi.restoreAllMocks()
  await closeApps()
})

it('keeps entries without a connection and sends each of them once, when it is back', async () => {
  const { router } = await openApp(server, '/waiting', AMINA)
  offline(true)
  const form = await card('Add an entry')
  await userEvent.type(within(form).getByLabelText('Title'), 'Buy resistors')
  await press('Save', form)
  await within(form).findByText('Task saved.')
  await userEvent.selectOptions(within(form).getByLabelText('What'), 'Expense')
  await press('Save', form)
  expect(within(form).getByText(/amount/i, { selector: '.error' })).toBeInTheDocument()
  await userEvent.type(within(form).getByLabelText('Amount'), '120')
  await userEvent.type(within(form).getByLabelText('Note'), 'Rickshaw')
  await press('Save', form)
  await within(form).findByText('Expense saved.')
  await userEvent.selectOptions(within(form).getByLabelText('What'), 'Study time')
  await userEvent.type(within(form).getByLabelText('Minutes'), '45')
  await press('Save', form)
  await within(form).findByText('Study time saved.')
  await userEvent.selectOptions(within(form).getByLabelText('What'), 'Study plan')
  await userEvent.type(within(form).getByLabelText('Title'), 'Chapter 3')
  await userEvent.type(within(form).getByLabelText('Minutes'), '60')
  await press('Save', form)
  await within(form).findByText('Study plan saved.')

  const list = await card('Waiting on this device')
  expect(within(list).getByText('Task: Buy resistors')).toBeInTheDocument()
  expect(within(list).getByText('Money entry: BDT 120')).toBeInTheDocument()
  expect(within(list).getAllByRole('listitem')).toHaveLength(4)
  await visit(router, '/settings')
  expect(await screen.findByText('4 entries wait on this device for a connection.')).toBeInTheDocument()
  expect(await rows('select 1 from public.tasks')).toEqual([])

  connect()
  await waitFor(() => expect(readWaiting(amina)).toEqual([]))
  expect(await rows('select title, user_id from public.tasks')).toEqual([{ title: 'Buy resistors', user_id: amina }])
  expect(await rows('select amount::float, notes, type from public.transactions')).toEqual([{ amount: 120, notes: 'Rickshaw', type: 'expense' }])
  expect(await rows('select minutes from public.study_sessions')).toEqual([{ minutes: 45 }])
  expect(await rows('select title from public.study_plans')).toEqual([{ title: 'Chapter 3' }])
  await waitFor(() => expect(screen.queryByText(/on this device for a connection/)).toBeNull())
}, 30_000)

it('works in the usual forms, and shows the entry on an open page once it has arrived', async () => {
  await openApp(server, '/tasks', AMINA)
  await userEvent.click((await screen.findAllByRole('button', { name: /^(Add|New) task$/ }))[0] as Element)
  const box = await dialog(/task$/i)
  await userEvent.type(within(box).getByLabelText('Title'), 'Call the lab')
  offline(true)
  await press('Save task', box)
  expect(await screen.findByText('1 entry waits on this device for a connection.')).toBeInTheDocument()
  connect()
  // What the page could not load while offline is tried again a second later.
  expect(await screen.findByText('Call the lab', {}, { timeout: 5000 })).toBeInTheDocument()
})

it('sends at once when the connection returns during an attempt that is failing', async () => {
  const { client } = await openApp(server, '/settings', AMINA)
  offline(true)
  await act(() => addOrWait(client, 'tasks', TASK))
  offline(false)
  let fail = () => {}
  vi.spyOn(server, 'handle').mockImplementationOnce(() => new Promise((_, reject) => (fail = () => reject(new TypeError('Failed to fetch')))))
  await act(async () => {
    const failing = sendWaiting(client, amina)
    await vi.waitFor(() => expect(server.handle).toHaveBeenCalled())
    const next = sendWaiting(client, amina)
    fail()
    await Promise.all([failing, next])
  })
  await waitFor(() => expect(readWaiting(amina)).toEqual([]))
  expect(await rows('select title from public.tasks')).toEqual([{ title: 'Written offline' }])
})

it('does not save twice when only the answer was lost', async () => {
  const { client } = await openApp(server, '/settings', AMINA)
  const handle = server.handle.bind(server)
  let lose = true
  const spy = vi.spyOn(server, 'handle').mockImplementation(async (request) => {
    const answer = await handle(request)
    if (lose && request.method === 'POST' && request.url.includes('/tasks')) throw new TypeError('Failed to fetch')
    return answer
  })
  await act(() => addOrWait(client, 'tasks', TASK))
  expect(await rows('select 1 from public.tasks')).toHaveLength(1)
  lose = false
  await act(() => sendWaiting(client, amina))
  await waitFor(() => expect(readWaiting(amina)).toEqual([]))
  expect(spy).toHaveBeenCalled()
  expect(await rows('select title from public.tasks')).toEqual([{ title: 'Written offline' }])
})

it('keeps what the server refuses, says why, and sends the rest', async () => {
  const { client, router } = await openApp(server, '/settings', AMINA)
  offline(true)
  await act(() => addOrWait(client, 'water_logs', { drunk_on: '2026-12-28', amount_ml: 0 }))
  await act(() => addOrWait(client, 'tasks', TASK))
  connect()
  expect(await screen.findByText('1 entry was not accepted by the server.')).toBeInTheDocument()
  expect(await rows('select title from public.tasks')).toHaveLength(1)
  await visit(router, '/waiting')
  expect(await screen.findByText(/One of the values is not allowed/)).toBeInTheDocument()
  await press('Remove Water: 0 ml')
  await press('Remove this entry')
  expect(await screen.findByText(/Nothing is waiting/)).toBeInTheDocument()
})

it('never shows or sends the entries of one person to another account', async () => {
  const first = await openApp(server, '/settings', AMINA)
  offline(true)
  await act(() => addOrWait(first.client, 'tasks', TASK))
  offline(false)
  await act(() => first.client.auth.signOut({ scope: 'local' }))
  expect(readWaiting(amina)).toHaveLength(1)
  await act(async () => void (await first.client.auth.signInWithPassword({ email: KARIM, password: PASSWORD })))
  await visit(first.router, '/waiting')
  expect(await screen.findByText(/Nothing is waiting/)).toBeInTheDocument()
  // Even a wrong call cannot put it into the other account.
  await sendWaiting(first.client as SupabaseClient, amina)
  expect(await rows('select 1 from public.tasks')).toEqual([])
  expect(readWaiting(amina)).toHaveLength(1)
  expect(readWaiting(karim)).toEqual([])
  await act(async () => void (await first.client.auth.signInWithPassword({ email: AMINA, password: PASSWORD })))
  await waitFor(async () => expect(await rows('select user_id from public.tasks')).toEqual([{ user_id: amina }]))
})

it('shows an error instead of losing an entry when the device cannot keep it, and gives up waiting after a while', async () => {
  const { client } = await openApp(server, '/settings', AMINA)
  offline(true)
  const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('full', 'QuotaExceededError')
  })
  await expect(addOrWait(client, 'tasks', TASK)).rejects.toThrow('could not reach the server')
  full.mockRestore()
  offline(false)
  vi.spyOn(server, 'handle').mockImplementation(() => new Promise(() => undefined))
  vi.useFakeTimers()
  const saving = addOrWait(client, 'tasks', TASK)
  await act(() => vi.advanceTimersByTimeAsync(8100))
  await saving
  vi.useRealTimers()
  expect(readWaiting(amina)).toHaveLength(1)
  act(() => clearWaiting(amina))
})

it('leads from a page that cannot load to the page that can add', async () => {
  const { router } = await openApp(server, '/settings', AMINA)
  offline(true)
  await visit(router, '/money/transactions')
  await userEvent.click(await screen.findByRole('link', { name: 'Add an entry without a connection' }, { timeout: 15_000 }))
  expect(await screen.findByRole('heading', { name: 'Without a connection' })).toBeInTheDocument()
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  await visit(router, '/settings')
  act(() => void window.dispatchEvent(new Event('offline')))
  expect(await screen.findByText(/You are offline\. You can still add/)).toBeInTheDocument()
}, 20_000)
