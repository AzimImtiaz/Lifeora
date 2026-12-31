import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { card, closeApps, dialog, openApp, press, submit, PASSWORD } from './app'
import { createTestServer, type TestServer } from './server'

const AMINA = 'amina@example.test'
let server: TestServer
let amina: string
let rafi: string
beforeAll(async () => {
  server = await createTestServer()
  amina = await server.addUser(AMINA, PASSWORD, 'Amina')
  rafi = await server.addUser('rafi@example.test', PASSWORD, 'Rafi')
}, 30_000)
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 27, 9) })
  await server.database.db.exec('delete from public.transactions; delete from public.subscriptions; delete from public.debts; delete from public.money_categories; delete from public.tasks; delete from public.trackers')
})
afterEach(async () => {
  vi.useRealTimers()
  await closeApps()
})
const add = (table: string, values: Record<string, unknown>, user = amina) => server.database.insert(user, table, values)
const rows = async (sql: string) => (await server.database.db.query<Record<string, unknown>>(sql)).rows
const record = (user: string | null, item: string, expected: string, paid = expected) =>
  server.database.as(user, async (tx) => (await tx.query<{ next: string }>('select public.record_recurring($1, $2, $3)::text as next', [item, expected, paid])).rows[0]?.next)

describe('recording a due payment in the database', () => {
  it('returns to the 31st after a short month, and handles weeks and leap years', async () => {
    const rent = await add('subscriptions', { name: 'Rent', amount: 100, billing_period: 'monthly', next_due_on: '2027-01-31', billing_day: 31 })
    expect(await record(amina, rent, '2027-01-31')).toBe('2027-02-28')
    expect(await record(amina, rent, '2027-02-28')).toBe('2027-03-31')
    const gym = await add('subscriptions', { name: 'Gym', amount: 5, billing_period: 'weekly', next_due_on: '2026-12-28' })
    expect(await record(amina, gym, '2026-12-28')).toBe('2027-01-04')
    const domain = await add('subscriptions', { name: 'Domain', amount: 5, billing_period: 'yearly', next_due_on: '2028-02-29', billing_day: 29 })
    expect(await record(amina, domain, '2028-02-29')).toBe('2029-02-28')
  })
  it('records each payment once, only for its owner, and nothing for paused entries', async () => {
    const rent = await add('subscriptions', { name: 'Rent', amount: 100, billing_period: 'monthly', next_due_on: '2026-12-27' })
    await expect(record(rafi, rent, '2026-12-27')).rejects.toThrow(/no longer exists/)
    await expect(record(null, rent, '2026-12-27')).rejects.toThrow(/permission denied/)
    await record(amina, rent, '2026-12-27')
    await expect(record(amina, rent, '2026-12-27')).rejects.toThrow(/already recorded/)
    const paused = await add('subscriptions', { name: 'Old', amount: 1, billing_period: 'monthly', next_due_on: '2026-12-27', active: false })
    await expect(record(amina, paused, '2026-12-27')).rejects.toThrow(/already recorded or changed/)
    expect(await rows('select count(*)::int as n from public.transactions')).toEqual([{ n: 1 }])
  })
  it('keeps categories to their own type', async () => {
    const salary = await add('money_categories', { name: 'Salary', type: 'income' })
    await expect(add('subscriptions', { name: 'x', amount: 1, billing_period: 'monthly', category_id: salary })).rejects.toThrow(/foreign key/)
    await add('subscriptions', { name: 'Job', type: 'income', amount: 1, billing_period: 'monthly', category_id: salary })
    await server.database.db.query('delete from public.money_categories')
    expect(await rows('select type, category_id from public.subscriptions')).toEqual([{ type: 'income', category_id: null }])
  })
})

it('adds a recurring entry, records it as a transaction, pauses, resumes and deletes it', async () => {
  await add('money_categories', { name: 'Housing', type: 'expense' })
  await openApp(server, '/money/recurring', AMINA)
  await press('Add bill')
  await submit('Add bill or income', { Name: 'Rent', Category: 'Housing', Amount: '9000', 'Next due on': '2026-12-25', 'Payment method': 'bank' }, 'Save')
  await screen.findByText('Due since 25 Dec 2026')
  await press('Record Rent')
  await submit('Record Rent', {}, 'Add to entries')
  await screen.findByText('Next on 25 Jan 2027')
  expect(await rows('select type, amount, occurred_on::text, notes, payment_method, subscription_id is not null as linked, category_id is not null as sorted from public.transactions')).toEqual([
    { type: 'expense', amount: '9000.00', occurred_on: '2026-12-25', notes: 'Rent', payment_method: 'bank', linked: true, sorted: true },
  ])
  await press('Pause Rent')
  await press('Pause', await dialog('Pause'))
  await screen.findByText('No bills yet')
  await card('Paused')
  await press('Resume Rent')
  await press('Resume', await dialog('Resume'))
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Paused' })).not.toBeInTheDocument())
  await press('Delete Rent')
  await press('Delete recurring entry', await dialog('Delete recurring entry'))
  await screen.findByText('No bills yet')
  expect(await rows('select count(*)::int as n from public.transactions')).toEqual([{ n: 1 }])
}, 60_000)

it('tracks a debt until it is settled, and refuses to take more than is left', async () => {
  await openApp(server, '/money/debts', AMINA)
  await press('Add debt')
  await submit('Add debt', { 'Person or company': 'Karim', Amount: '500', 'Due on (optional)': '2026-12-20', Since: '2026-12-01' }, 'Save debt')
  const box = await card('Karim')
  expect(within(box).getByText(/was due 20 Dec 2026/)).toBeVisible()
  await press('Record payment: Karim')
  await submit('Payment: Karim', { 'Amount in BDT': '200.50' }, 'Save payment')
  await waitFor(async () => expect(within(await card('Karim')).getByRole('meter', { name: /299\.5.* left/ })).toBeVisible())
  await press('Record payment: Karim')
  const pay = await dialog('Payment: Karim')
  await userEvent.clear(within(pay).getByLabelText('Amount in BDT'))
  await userEvent.type(within(pay).getByLabelText('Amount in BDT'), '300')
  await press('Save payment', pay)
  expect(within(pay).getByText(/Only .*299\.5.* is left/)).toBeVisible()
  await submit('Payment: Karim', { 'Amount in BDT': '299.50' }, 'Save payment')
  await screen.findByText('No open debts')
  await card('Settled')
  await press('Edit debt: Karim')
  await submit('Edit debt', { Amount: '400' }, 'Save debt').catch(() => undefined)
  expect(screen.getByText(/500.* is already paid/)).toBeVisible()
  await submit('Edit debt', { Amount: '600', 'Notes (optional)': 'Bike' }, 'Save debt')
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Settled' })).not.toBeInTheDocument())
  expect(await rows('select amount, notes from public.debts')).toEqual([{ amount: '600.00', notes: 'Bike' }])
}, 60_000)

it('shows what is due on the dashboard, and a start list only while the account is empty', async () => {
  const first = await openApp(server, '/', AMINA)
  await card('Getting started')
  first.unmount()
  await add('subscriptions', { name: 'Internet', amount: 800, billing_period: 'monthly', next_due_on: '2026-12-27' })
  await add('debts', { person: 'Karim', direction: 'i_owe', amount: 300, started_on: '2026-12-01', due_on: '2026-12-27' })
  await add('trackers', { name: 'Sleep' })
  await openApp(server, '/', AMINA)
  const today = await card('Today')
  for (const name of ['Internet', 'Karim', 'Sleep']) expect(await within(today).findByRole('link', { name })).toBeVisible()
  expect(within(await card('Bills and debts')).getByText(/due today/)).toBeVisible()
  expect(screen.queryByRole('heading', { name: 'Getting started' })).not.toBeInTheDocument()
})
