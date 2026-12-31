import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { card, closeApps, dialog, openApp, press, submit, visit, PASSWORD } from './app'
import { createTestServer, type TestServer } from './server'

const AMINA = 'amina@example.test'
let server: TestServer
let amina: string
let rafi: string
let saved: Blob[]

beforeAll(async () => {
  server = await createTestServer()
  amina = await server.addUser(AMINA, PASSWORD, 'Amina')
  rafi = await server.addUser('rafi@example.test', PASSWORD, 'Rafi')
}, 30_000)
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 27, 9) })
  await server.database.db.exec('delete from public.transactions; delete from public.money_categories; delete from public.debts; delete from public.money_counts; delete from public.money_transfers; delete from public.savings_goals')
  saved = []
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: (blob: Blob) => (saved.push(blob), 'blob:x'), revokeObjectURL: () => undefined }))
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
})
afterEach(async () => {
  vi.useRealTimers()
  await closeApps()
})

const add = (table: string, values: Record<string, unknown>, user = amina) => server.database.insert(user, table, values)
const entry = (type: 'income' | 'expense', amount: number, occurred_on: string, values: Record<string, unknown> = {}, user = amina) => add('transactions', { type, amount, occurred_on, ...values }, user)
const count = (amount: number, counted_on: string, values: Record<string, unknown> = {}, user = amina) => add('money_counts', { amount, counted_on, ...values }, user)
const sql = (text: string, user = amina) => server.database.as(user, async (tx) => (await tx.query<Record<string, unknown>>(text)).rows)
const closing = async (to = '2026-12-31') =>
  Object.fromEntries((await sql(`select to_char(month, 'MM') as m, closing::float, difference::float from public.money_months('${to}')`)).map((row) => [row.m, [row.closing, row.difference]]))

it('follows entries and loans from the first count, backwards and forwards', async () => {
  await entry('income', 6000, '2026-01-10')
  await entry('expense', 7800, '2026-01-20')
  expect(await closing()).toEqual({ '01': [null, 0] })
  await count(90200, '2026-01-31')
  await entry('income', 15500, '2026-02-10')
  await entry('expense', 1000, '2026-02-11')
  expect(await closing()).toEqual({ '01': [90200, 0], '02': [104700, 0] })
  // Lending takes money away and getting it back returns it. Borrowing is the other way round.
  const lent = await add('debts', { person: 'Omar', direction: 'owed_to_me', amount: 500, started_on: '2026-03-01' })
  await add('debt_payments', { debt_id: lent, amount: 200, paid_on: '2026-04-01' })
  const owed = await add('debts', { person: 'Karim', direction: 'i_owe', amount: 1000, started_on: '2026-05-01' })
  await add('debt_payments', { debt_id: owed, amount: 400, paid_on: '2026-06-01' })
  expect(await closing()).toMatchObject({ '03': [104200, 0], '04': [104400, 0], '05': [105400, 0], '06': [105000, 0] })
  // An old entry that is added later changes what there was before the count, not what there is now.
  await entry('expense', 1000, '2026-01-05')
  expect(await closing()).toMatchObject({ '01': [90200, 0], '06': [105000, 0] })
  // Money put aside for a goal is still there.
  const goal = await add('savings_goals', { name: 'Laptop', target: 5000 })
  await add('savings_entries', { savings_goal_id: goal, amount: 700, saved_on: '2026-06-02' })
  expect(await closing()).toMatchObject({ '06': [105000, 0] })
})

it('finds what is missing in the month it was noticed, until the entry turns up', async () => {
  await count(82000, '2026-11-01')
  await entry('expense', 2000, '2026-11-10')
  await count(60000, '2026-11-30')
  await entry('income', 1000, '2026-12-05')
  expect(await closing()).toEqual({ '11': [60000, -20000], '12': [61000, 0] })
  await entry('expense', 20000, '2026-11-15')
  expect(await closing()).toEqual({ '11': [60000, 0], '12': [61000, 0] })
  // More than one count on a day: each is compared with the one before it.
  await count(61500, '2026-12-05', { created_at: '2030-01-01T10:00:00Z' })
  await count(61400, '2026-12-05', { created_at: '2030-01-01T11:00:00Z' })
  expect((await sql('select difference::float from public.money_count_status order by counted_on, created_at')).map((row) => row.difference)).toEqual([null, 0, 500, -100])
  expect(await closing()).toMatchObject({ '12': [61400, 400] })
  // What is written down after a count on the same day comes after it.
  await entry('expense', 400, '2026-12-05', { created_at: '2030-01-01T12:00:00Z' })
  expect(await closing()).toMatchObject({ '12': [61000, 400] })
  // Nothing from later days, other currencies or other people.
  await entry('expense', 9, '2026-12-30')
  await entry('expense', 9, '2026-12-05', { currency: 'USD' })
  await count(9, '2026-12-05', { currency: 'USD' })
  await entry('expense', 9, '2026-12-05', {}, rafi)
  await count(9, '2026-12-06', {}, rafi)
  expect(await closing('2026-12-27')).toMatchObject({ '12': [61000, 400] })
  await expect(count(-1, '2026-12-05')).rejects.toThrow(/check constraint/)
})

it('asks once, shows it on the overview, and says what is missing at the next count', async () => {
  const mother = await add('money_categories', { name: 'To mother', type: 'expense' })
  await entry('income', 20400, '2026-12-01')
  await entry('expense', 2400, '2026-12-02', { category_id: mother })
  await add('debts', { person: 'Nadia', direction: 'owed_to_me', amount: 1000, started_on: '2026-12-03' })
  const user = userEvent.setup()
  await openApp(server, '/money', AMINA)
  await screen.findByText('How much have you saved so far?')
  // The month starts at zero and counts loans too; what there was before is not in it.
  expect(await card('December 2026')).toHaveTextContent('Left this month৳17,000Income৳20,400Expenses৳2,400Loans-৳1,000')
  await press('Enter it')
  await press('Save', await dialog('Total savings'))
  await screen.findByText('Enter at least one amount.')
  await userEvent.type(screen.getByLabelText('Bank'), 'x')
  await press('Save', await dialog('Total savings'))
  await screen.findByText('Enter an amount, with at most 2 decimals.')
  await submit('Total savings', { Cash: '60000', Bank: '30000' }, 'Save')
  const line = (await screen.findByText('Total savings')).closest('div') as HTMLElement
  expect(line).toHaveTextContent('Total savings৳90,000Month by monthCash৳60,000Bank৳30,000bKash / Nagad৳0')

  await user.click(within(line).getByRole('link', { name: 'Month by month' }))
  const months = await card('Month by month')
  expect(within(months).getByText('December 2026').closest('summary')).toHaveTextContent('December 2026Savings ৳90,000+৳17,000')
  await user.click(within(months).getByText('December 2026'))
  await within(months).findByText('To mother')
  const text = months.querySelector('dl')?.textContent
  expect(text).toBe('Income+৳20,400No category৳20,400Expenses-৳2,400To mother৳2,400Loans given-৳1,000Left this month+৳17,000Savings before৳73,000Savings now৳90,000')
  within(months).getByText('88% of the income was not spent.')

  // The clock of the test stands still, also in the database.
  vi.setSystemTime(new Date(2026, 11, 27, 10))
  await press('Count my money')
  const box = await dialog('Count my money')
  // What should be there is filled in already.
  expect(within(box).getByRole('status')).toHaveTextContent('Total ৳90,000: Exactly right')
  await user.clear(within(box).getByLabelText('Cash'))
  await user.type(within(box).getByLabelText('Cash'), '45000')
  within(box).getByText('৳15,000 missing. By your entries ৳60,000.')
  expect(within(box).getByRole('status')).toHaveTextContent('Total ৳75,000: ৳15,000 missing')
  await press('Save', box)
  await waitFor(() => expect(screen.getByText('December 2026').closest('summary')).toHaveTextContent('Savings ৳75,000৳15,000 missing+৳17,000'))
  await press('Export months as CSV')
  expect((await saved[0]?.text())?.replaceAll('"', '')).toContain('2026-12,73000,20400,2400,1000,0,0,0,-15000,17000,75000,BDT')

  // A count made by mistake can be taken away.
  const list = await card('Month by month')
  if (!within(list).queryByText('Counted ৳75,000')) await user.click(within(list).getByText('December 2026'))
  await user.click(await within(list).findByRole('button', { name: 'Delete count: ৳75,000, 27 Dec 2026' }))
  await press('Delete count', await dialog('Delete count'))
  await waitFor(() => expect(screen.getByText('December 2026').closest('summary')).toHaveTextContent('December 2026Savings ৳90,000+৳17,000'))
  expect(await sql('select amount::float from public.money_counts')).toEqual([{ amount: 90000 }])
})

it('takes a count of an earlier day, and none of a day that has not come', async () => {
  const { router } = await openApp(server, '/money/months', AMINA)
  await press('Enter it')
  const box = await dialog('Total savings')
  await userEvent.type(within(box).getByLabelText('Cash'), '0')
  await userEvent.clear(within(box).getByLabelText('Counted on'))
  await userEvent.type(within(box).getByLabelText('Counted on'), '2026-12-28')
  await press('Save', box)
  await screen.findByText('This day has not come yet.')
  await submit('Total savings', { 'Counted on': '2026-01-01' }, 'Save')
  await waitFor(async () => expect(await sql('select counted_on::text as day, amount::float from public.money_counts')).toEqual([{ day: '2026-01-01', amount: 0 }]))
  await screen.findByText('January 2026')
  await visit(router, '/money/reports')
  expect(within(screen.getByRole('navigation', { name: 'Reports' })).getByRole('link', { name: 'Charts' })).toHaveClass('active')
})

const places = async (to = '2026-12-31') => Object.fromEntries((await sql(`select place, amount::float from public.money_places('${to}')`)).map((row) => [row.place, row.amount]))

it('follows cash, bank and mobile banking apart from the latest count', async () => {
  await count(900, '2026-11-30')
  expect(await places()).toEqual({})
  await count(1000, '2026-12-01', { cash: 600, bank: 300, mobile_banking: 100 })
  await entry('expense', 50, '2026-12-02', { payment_method: 'mobile_banking' })
  await entry('income', 400, '2026-12-03', { payment_method: 'bank' })
  // Without a payment method it is cash.
  await entry('expense', 20, '2026-12-03')
  await entry('expense', 7, '2026-11-20', { payment_method: 'bank' })
  const lent = await add('debts', { person: 'Omar', direction: 'owed_to_me', amount: 200, started_on: '2026-12-04', payment_method: 'bank' })
  await add('debt_payments', { debt_id: lent, amount: 80, paid_on: '2026-12-05', payment_method: 'mobile_banking' })
  await add('money_transfers', { amount: 250, moved_on: '2026-12-06', from_place: 'bank', to_place: 'cash' })
  await add('money_transfers', { amount: 9, moved_on: '2026-12-06', from_place: 'bank', to_place: 'cash', currency: 'USD' })
  await add('money_transfers', { amount: 9, moved_on: '2026-12-06', from_place: 'bank', to_place: 'cash' }, rafi)
  expect(await places()).toEqual({ cash: 830, bank: 250, mobile_banking: 130 })
  expect(await places('2026-12-04')).toEqual({ cash: 580, bank: 500, mobile_banking: 50 })
  // The three places are always the total, which moving money does not change.
  expect(await closing()).toMatchObject({ '12': [1210, 100] })
  await expect(count(10, '2026-12-07', { cash: 5, bank: 4, mobile_banking: 0 })).rejects.toThrow(/check constraint/)
  await expect(count(10, '2026-12-07', { cash: 10 })).rejects.toThrow(/check constraint/)
  await expect(add('money_transfers', { amount: 1, moved_on: '2026-12-06', from_place: 'bank', to_place: 'bank' })).rejects.toThrow(/check constraint/)
})

it('moves money from the bank to cash, takes it back, and spends from the chosen place', async () => {
  await count(1000, '2026-12-01', { cash: 600, bank: 300, mobile_banking: 100 })
  const { router } = await openApp(server, '/money/months', AMINA)
  await press('Move money')
  const box = await dialog('Move money')
  await userEvent.type(within(box).getByLabelText('Amount in BDT'), '200')
  await userEvent.click(within(within(box).getByLabelText('To')).getByRole('radio', { name: 'Bank' }))
  await press('Save', box)
  await screen.findByText('Choose two different places.')
  await submit('Move money', { To: 'Cash' }, 'Save')
  const total = async () => (await card('Total savings')).textContent
  await waitFor(async () => expect(await total()).toContain('৳1,000Cash৳800Bank৳100bKash / Nagad৳100'))
  within(await card('Moved money')).getByText('Bank to Cash, 27 Dec 2026')
  await press('Delete move: ৳200, 27 Dec 2026')
  await press('Delete move', await dialog('Delete move'))
  await waitFor(async () => expect(await total()).toContain('Cash৳600Bank৳300bKash / Nagad৳100'))
  await visit(router, '/money')
  await press('Add expense')
  await submit('Add expense', { Amount: '30', 'Paid from': 'bKash / Nagad' }, 'Save entry')
  await waitFor(() => expect(screen.getByText('Total savings').closest('div')).toHaveTextContent('৳970Month by monthCash৳600Bank৳300bKash / Nagad৳70'))
  await visit(router, '/money/debts')
  await press('Add debt')
  await submit('Add debt', { 'Person or company': 'Omar', Direction: 'owed_to_me', Amount: '100', 'Money moved in or out of': 'Bank' }, 'Save debt')
  await waitFor(async () => expect(await places()).toEqual({ cash: 600, bank: 200, mobile_banking: 70 }))
})
