import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { card, closeApps, dialog, openApp, press, submit, visit, PASSWORD } from './app'
import { createTestServer, type TestServer } from './server'

const AMINA = 'amina@example.test'
const RAFI = 'rafi@example.test'
let server: TestServer
let amina: string
let rafi: string
let saved: Blob[]

beforeAll(async () => {
  server = await createTestServer()
  amina = await server.addUser(AMINA, PASSWORD, 'Amina')
  rafi = await server.addUser(RAFI, PASSWORD, 'Rafi')
}, 30_000)
beforeEach(async () => {
  // A Sunday, and the first day of Amina's week.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 27, 9) })
  await server.database.db.exec('delete from public.students; delete from public.transactions; delete from public.money_categories; delete from public.budgets; delete from public.savings_goals')
  saved = []
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: (blob: Blob) => (saved.push(blob), 'blob:x'), revokeObjectURL: () => undefined }))
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
})
afterEach(async () => {
  vi.useRealTimers()
  await closeApps()
})

const rows = async (sql: string) => (await server.database.db.query<Record<string, unknown>>(sql)).rows
const add = (table: string, values: Record<string, unknown>, user = amina) => server.database.insert(user, table, values)
const spend = (amount: number, occurred_on: string, values: Record<string, unknown> = {}) => add('transactions', { type: 'expense', amount, occurred_on, ...values })
const asAmina = (sql: string) => server.database.as(amina, async (tx) => (await tx.query<Record<string, unknown>>(sql)).rows)

describe('rules in the database', () => {
  it('keeps categories to their own type, payment methods to the list, and names unique', async () => {
    const food = await add('money_categories', { name: 'Food', type: 'expense' })
    const salary = await add('money_categories', { name: 'Salary', type: 'income' })
    await expect(spend(1, '2026-12-01', { category_id: salary })).rejects.toThrow(/foreign key/)
    await expect(add('budgets', { category_id: salary, period: 'monthly', amount: 1 })).rejects.toThrow(/foreign key/)
    await expect(spend(1, '2026-12-01', { payment_method: 'cheque' })).rejects.toThrow(/check constraint/)
    await expect(add('money_categories', { name: 'food ', type: 'expense' })).rejects.toThrow(/duplicate key/)
    await spend(5, '2026-12-01', { category_id: food })
    await add('budgets', { category_id: food, period: 'monthly', amount: 1 })
    await asAmina(`delete from public.money_categories where id = '${food}'`)
    expect(await rows('select category_id, type from public.transactions')).toEqual([{ category_id: null, type: 'expense' }])
    expect(await rows('select 1 from public.budgets')).toEqual([])
  })

  it('changes tuition income only through its payment', async () => {
    const student = await add('students', { name: 'Nadia' })
    const payment = await add('tuition_payments', { student_id: student, amount: 100, paid_on: '2026-12-01', payment_method: 'bank' })
    await expect(asAmina('update public.transactions set amount = 1')).rejects.toThrow(/comes from Tuition/)
    await expect(asAmina('delete from public.transactions')).rejects.toThrow(/comes from Tuition/)
    await asAmina(`update public.tuition_payments set payment_method = 'cash', amount = 120 where id = '${payment}'`)
    expect(await rows('select amount, payment_method from public.transactions')).toEqual([{ amount: '120.00', payment_method: 'cash' }])
    await asAmina(`delete from public.students where id = '${student}'`)
    expect(await rows('select 1 from public.transactions')).toEqual([])
  })

  it('measures each budget over its own period, in its own currency, for its own user', async () => {
    await asAmina('update public.profiles set week_starts_on = 1')
    for (const period of ['daily', 'weekly', 'monthly', 'yearly']) await add('budgets', { period, amount: 100 })
    await spend(1, '2026-12-27')
    await spend(2, '2026-12-21')
    await spend(4, '2026-12-20')
    await spend(8, '2026-01-01')
    await spend(16, '2025-12-31')
    await spend(32, '2026-12-27', { currency: 'USD' })
    await add('transactions', { type: 'income', amount: 64, occurred_on: '2026-12-27' })
    await add('transactions', { type: 'expense', amount: 128, occurred_on: '2026-12-27' }, rafi)
    const spent = await asAmina("select period, spent::int from public.budget_status('2026-12-27') order by spent")
    await asAmina('update public.profiles set week_starts_on = 0')
    expect(spent).toEqual([
      { period: 'daily', spent: 1 },
      { period: 'weekly', spent: 3 },
      { period: 'monthly', spent: 7 },
      { period: 'yearly', spent: 15 },
    ])
    const seen = await server.database.as(rafi, async (tx) => (await tx.query("select total::int, entries::int from public.money_totals('2026-01-01', '2026-12-31', true)")).rows)
    expect(seen).toEqual([{ total: 128, entries: 1 }])
    await expect(server.database.as(null, (tx) => tx.query("select * from public.budget_status('2026-12-27')"))).rejects.toThrow(/permission denied/)
  })

  it('never lets a savings goal go below zero', async () => {
    const goal = await add('savings_goals', { name: 'Laptop', target: 100 })
    const first = await add('savings_entries', { savings_goal_id: goal, amount: 50, saved_on: '2026-12-01' })
    await expect(add('savings_entries', { savings_goal_id: goal, amount: -50.01, saved_on: '2026-12-02' })).rejects.toThrow(/does not have that much/)
    await add('savings_entries', { savings_goal_id: goal, amount: -20, saved_on: '2026-12-02' })
    await expect(asAmina(`delete from public.savings_entries where id = '${first}'`)).rejects.toThrow(/does not have that much/)
    await asAmina(`delete from public.savings_goals where id = '${goal}'`)
    expect(await rows('select 1 from public.savings_entries')).toEqual([])
  })
})

describe('entries', () => {
  it('adds, checks, edits and deletes income and expenses', async () => {
    await add('money_categories', { name: 'Food', type: 'expense' })
    await add('money_categories', { name: 'Salary', type: 'income' })
    await openApp(server, '/money/transactions', AMINA)
    await press('Add entry')
    const box = await dialog('Add entry')
    await press('Save entry', box)
    expect(within(box).getByText(/amount above 0/)).toBeVisible()
    expect(within(box).queryByRole('radio', { name: 'Salary' })).not.toBeInTheDocument()
    await submit('Add entry', { Amount: '250.75', Category: 'Food', 'Payment method': 'Mobile Banking', Date: '2026-12-26', Note: 'Lunch' }, 'Save entry')
    expect(within(await screen.findByRole('region', { name: 'Yesterday' })).getByText('Food · Mobile Banking')).toBeVisible()
    expect(await rows('select user_id, type, amount, payment_method, occurred_on::text from public.transactions')).toEqual([
      { user_id: amina, type: 'expense', amount: '250.75', payment_method: 'mobile_banking', occurred_on: '2026-12-26' },
    ])
    await press(/^Edit: Lunch/)
    await press('Income', await dialog('Edit entry'))
    await submit('Edit entry', { Category: 'Salary', Amount: '900', Note: 'Bonus' }, 'Save entry')
    expect(await screen.findByText('Bonus')).toBeVisible()
    expect(await rows('select t.type, c.name from public.transactions t join public.money_categories c on c.id = t.category_id')).toEqual([{ type: 'income', name: 'Salary' }])
    await press(/^Delete: Bonus/)
    await submit('Delete entry', {}, 'Delete entry')
    expect(await screen.findByText('No entries yet')).toBeVisible()
    expect(await rows('select 1 from public.transactions')).toEqual([])
  })

  it('searches, filters, shows more, and exports every match', async () => {
    const food = await add('money_categories', { name: 'Food', type: 'expense' })
    await spend(75, '2026-12-05', { category_id: food, payment_method: 'cash', notes: '100% juice, "fresh"' })
    await spend(80, '2026-11-05', { payment_method: 'bank', notes: '100 pens' })
    await server.database.as(amina, (tx) => tx.exec("insert into public.transactions (type, amount, occurred_on, notes) select 'expense', n, '2026-01-01', 'Bulk ' || n from generate_series(1001, 1060) n"))
    await openApp(server, '/money/transactions', AMINA)
    expect(await screen.findByText('Latest 50')).toBeVisible()
    await press('Show more')
    expect(await screen.findByText('62 entries')).toBeVisible()

    const search = screen.getByLabelText('Search')
    await userEvent.type(search, '100%')
    expect(await screen.findByText('1 entry')).toBeVisible()
    expect(screen.getByText('100% juice, "fresh"')).toBeVisible()
    await press('Export CSV')
    await waitFor(() => expect(saved).toHaveLength(1))
    expect(await saved[0]?.text()).toBe('"Date","Type","Category","Amount","Currency","Payment method","Note"\r\n"2026-12-05","Expense","Food","75","BDT","Cash","100% juice, ""fresh"""')

    await press('Clear filters')
    await userEvent.selectOptions(await screen.findByLabelText('Payment method'), 'Bank')
    expect(await screen.findByText('100 pens')).toBeVisible()
    expect(screen.getByText('1 entry')).toBeVisible()
    await press('Clear filters')
    await userEvent.selectOptions(await screen.findByLabelText('Category'), 'Food')
    await userEvent.selectOptions(screen.getByLabelText('Type'), 'Income')
    expect(await screen.findByText('No matching entries')).toBeVisible()
  })

  it('shows tuition income without letting it be changed here', async () => {
    const student = await add('students', { name: 'Nadia' })
    await add('tuition_payments', { student_id: student, amount: 100, paid_on: '2026-12-01' })
    await openApp(server, '/money/transactions', AMINA)
    expect(await screen.findByText('Tuition: Nadia')).toBeVisible()
    expect(screen.getByRole('link', { name: 'From Tuition' })).toHaveAttribute('href', '/tuition/fees')
    expect(screen.queryByRole('button', { name: /^Edit:/ })).not.toBeInTheDocument()
  })
})

describe('overview', () => {
  it('shows this month, adds with an amount and one tap, and lists entries by day', async () => {
    await add('money_categories', { name: 'Food', type: 'expense' })
    await add('money_categories', { name: 'Salary', type: 'income' })
    await spend(100, '2026-12-26', { notes: 'Bus' })
    await spend(40, '2026-11-26')
    await spend(7, '2026-12-20', { currency: 'USD' })
    await openApp(server, '/money', AMINA)
    await press('Add income')
    await submit('Add income', { Amount: '500', Category: 'Salary' }, 'Save entry')
    await press('Add expense')
    const box = await dialog('Add expense')
    expect(within(box).queryByRole('button', { name: 'Income' })).not.toBeInTheDocument()
    expect(within(box).getByText('Date, payment method and currency').closest('details')).not.toHaveAttribute('open')
    await submit('Add expense', { Amount: '30', Category: 'Food' }, 'Save entry')
    const month = within(await card('December 2026'))
    expect(await month.findByText('৳370')).toBeVisible()
    expect(month.getByText('Left this month')).toBeVisible()
    expect(month.getByText('৳90 more spent than last month')).toBeVisible()
    expect(month.getByText('Also US$0.00 in and US$7.00 out')).toBeVisible()
    expect(within(await screen.findByRole('region', { name: 'Today' })).getByText('৳30 spent, ৳500 received')).toBeVisible()
    expect(within(await screen.findByRole('region', { name: 'Yesterday' })).getByText('Bus')).toBeVisible()
    expect(within(await card('Where it went this month')).getByRole('meter', { name: 'Food' })).toHaveAttribute('aria-valuetext', '৳30 · 23%')
    expect(await rows("select occurred_on::text, payment_method, currency from public.transactions where amount = 30")).toEqual([{ occurred_on: '2026-12-27', payment_method: 'cash', currency: 'BDT' }])
  })

  it('gives no total to a day that goes on below', async () => {
    await server.database.as(amina, (tx) => tx.exec("insert into public.transactions (type, amount, occurred_on, notes) select 'expense', n, '2026-12-27', 'Bulk ' || n from generate_series(1, 6) n"))
    await openApp(server, '/money', AMINA)
    const today = await screen.findByRole('region', { name: 'Today' })
    expect(within(today).getAllByRole('listitem')).toHaveLength(5)
    expect(today).not.toHaveTextContent('spent')
  })

  it('has four tabs, and marks the one a page belongs to', async () => {
    const { router } = await openApp(server, '/money', AMINA)
    const tabs = () => within(screen.getByRole('navigation', { name: 'Money' }))
    await waitFor(() => expect(tabs().getAllByRole('link').map((link) => link.textContent)).toEqual(['Overview', 'Entries', 'Bills, debts', 'Budgets']))
    for (const [page, tab] of [['reports', 'Overview'], ['categories', 'Entries'], ['debts', 'Bills, debts'], ['savings', 'Budgets']] as const) {
      await visit(router, `/money/${page}`)
      expect(tabs().getByRole('link', { name: tab })).toHaveAttribute('aria-current')
    }
  })
})

describe('periods and reports', () => {
  it('totals the day, week, month and year, by category and payment method', async () => {
    const food = await add('money_categories', { name: 'Food', type: 'expense' })
    await spend(30, '2026-12-27', { category_id: food, payment_method: 'cash' })
    await spend(10, '2026-12-10', { payment_method: 'bank' })
    await spend(100, '2026-11-30', { category_id: food })
    await spend(7, '2026-12-27', { currency: 'USD' })
    await add('transactions', { type: 'income', amount: 500, occurred_on: '2026-12-01' })
    await openApp(server, '/money/reports', AMINA)

    const amounts = async () => within(await card('Summary')).getAllByRole('definition').map((item) => item.textContent)
    expect(await screen.findByRole('heading', { name: 'December 2026' })).toBeVisible()
    expect(await amounts()).toEqual(['৳500', '৳40', '৳460', '৳60 less'])
    const categories = await card('By category')
    expect(within(categories).getByRole('meter', { name: 'Food' })).toHaveAttribute('aria-valuetext', '৳30 · 75%')
    expect(within(categories).getByRole('meter', { name: 'No category' })).toHaveAttribute('aria-valuetext', '৳10 · 25%')
    expect(within(await card('By payment method')).getByRole('meter', { name: 'Bank' })).toBeVisible()
    await press('Export category report as CSV')
    expect(await saved[0]?.text()).toBe('"Category","Entries","Amount","Currency","Share %"\r\n"Food","1","30","BDT","75"\r\n"No category","1","10","BDT","25"')

    await press('Day')
    await waitFor(async () => expect(await amounts()).toEqual(['৳0', '৳30', '-৳30', '৳30 more']))
    await press('Week')
    expect(await screen.findByRole('heading', { name: '27 Dec to 2 Jan 2027' })).toBeVisible()
    await press('Year')
    await waitFor(async () => expect(await amounts()).toEqual(['৳500', '৳140', '৳360', '৳140 more']))
    expect(screen.getByRole('row', { name: 'November ৳100' })).toBeInTheDocument()
    await press('Income')
    expect(await screen.findByRole('row', { name: 'December ৳500' })).toBeInTheDocument()
    await userEvent.selectOptions(screen.getByLabelText('Currency'), 'USD')
    await waitFor(async () => expect((await amounts())[1]).toBe('US$7.00'))
    await press('Previous year')
    expect(await screen.findByText('No income in this year.')).toBeVisible()
  })
})

describe('budgets', () => {
  it('warns near the limit and over it in one line on the overview, as entries change', async () => {
    await add('money_categories', { name: 'Food', type: 'expense' })
    await openApp(server, '/money/budgets', AMINA)
    await press('Add budget')
    await submit('Add budget', { 'Applies to': 'Food', Limit: '1000', 'Alert me at (% of the limit)': '75' }, 'Save budget')
    const month = await card('This month')
    expect(within(month).getByText('৳1,000 left')).toBeVisible()
    await press('Add budget')
    const box = await dialog('Add budget')
    await userEvent.selectOptions(within(box).getByLabelText('Applies to'), 'Food')
    await userEvent.type(within(box).getByLabelText('Limit'), '5')
    await press('Save budget', box)
    expect(await within(box).findByRole('alert')).toHaveTextContent('already have this budget')
    await press('Close', box)

    await userEvent.click(screen.getByRole('link', { name: 'Overview' }))
    await press('Add expense')
    await submit('Add expense', { Amount: '750', Category: 'Food' }, 'Save entry')
    expect(await screen.findByText('Food: ৳250 left')).toBeVisible()
    await add('budgets', { period: 'monthly', amount: 900 })
    await press('Add expense')
    await submit('Add expense', { Amount: '250.5', Category: 'Food' }, 'Save entry')
    expect(await screen.findByText('All spending: ৳100.5 over budget')).toBeVisible()
    expect(screen.getByRole('link', { name: '1 more' })).toHaveAttribute('href', '/money/budgets')
    await rows("delete from public.budgets where amount = 900")

    await userEvent.click(within(screen.getByRole('navigation', { name: 'Money' })).getByRole('link', { name: 'Budgets' }))
    expect(screen.queryByText(/over budget/)).not.toBeInTheDocument()
    expect(await screen.findByText('Over by ৳0.5')).toBeVisible()
    await press('Edit monthly budget: Food')
    await submit('Edit budget', { Limit: '5000' }, 'Save budget')
    expect(await screen.findByText('৳3,999.5 left')).toBeVisible()
    await press('Delete monthly budget: Food')
    await submit('Delete budget', {}, 'Delete budget')
    expect(await screen.findByText('No budgets yet')).toBeVisible()
  })
})

describe('savings', () => {
  it('saves towards a goal, refuses to withdraw too much, and deletes', async () => {
    await openApp(server, '/money/savings', AMINA)
    await press('Add goal')
    await submit('Add savings goal', { Name: 'Laptop', 'Target amount': '1000', 'Target date (optional)': '2027-06-01' }, 'Save goal')
    await press('Add money: Laptop')
    await submit('Add to Laptop', { 'Amount in BDT': '400' }, 'Add money')
    expect(await screen.findByText('৳600 to go, due 1 Jun 2027')).toBeVisible()
    await press('Withdraw: Laptop')
    const box = await dialog('Withdraw from Laptop')
    await userEvent.type(within(box).getByLabelText('Amount in BDT'), '401')
    await press('Withdraw', box)
    expect(await within(box).findByRole('alert')).toHaveTextContent('does not have that much saved')
    await submit('Withdraw from Laptop', { 'Amount in BDT': '100' }, 'Withdraw')
    expect(await screen.findByText('৳300 of ৳1,000')).toBeVisible()
    await press('Edit goal: Laptop')
    await submit('Edit savings goal', { 'Target amount': '300' }, 'Save goal')
    expect(await screen.findByText('Target reached')).toBeVisible()
    await press(/^Delete: Withdrew/)
    await submit('Delete savings entry', {}, 'Delete savings entry')
    expect(await screen.findByText('৳400 of ৳300')).toBeVisible()
    await press('Delete goal: Laptop')
    await submit('Delete savings goal', {}, 'Delete savings goal')
    expect(await screen.findByText('No savings goals yet')).toBeVisible()
  })
})

describe('categories', () => {
  it('adds a common set or your own, renames, archives and deletes', async () => {
    await openApp(server, '/money/categories', AMINA)
    await press('Add common categories')
    expect(await screen.findByText('Transport')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Add common categories' })).not.toBeInTheDocument()
    await press('Add category')
    const box = await dialog('Add category')
    await userEvent.type(within(box).getByLabelText('Name'), 'food')
    await press('Save category', box)
    expect(await within(box).findByRole('alert')).toHaveTextContent('already have a category')
    await submit('Add category', { Name: 'Pets' }, 'Save category')
    await press('Rename: Pets')
    await submit('Rename category', { Name: 'Cats' }, 'Save category')
    await press('Archive: Cats')
    await submit('Archive category', {}, 'Archive category')
    expect(await screen.findByText(/Archived, not offered/)).toBeVisible()
    await press('Delete: Cats')
    await submit('Delete category', {}, 'Delete category')
    await waitFor(() => expect(screen.queryByText('Cats')).not.toBeInTheDocument())
  })
})

describe('privacy', () => {
  it('shows nothing of one person to another', async () => {
    const food = await add('money_categories', { name: 'Food', type: 'expense' })
    await spend(75, '2026-12-05', { category_id: food, notes: 'Secret lunch' })
    await add('budgets', { period: 'monthly', amount: 1 })
    await add('savings_goals', { name: 'Hidden goal', target: 5 })
    const { router } = await openApp(server, '/money/transactions', RAFI)
    expect(await screen.findByText('No entries yet')).toBeVisible()
    for (const [page, empty] of [['budgets', 'No budgets yet'], ['savings', 'No savings goals yet'], ['categories', 'No categories yet'], ['reports', 'No expenses in this month.'], ['', 'Nothing spent yet this month.']] as const) {
      await visit(router, `/money/${page}`)
      expect(await screen.findByText(empty)).toBeVisible()
    }
    expect(document.body).not.toHaveTextContent(/Secret|Hidden|over the/)
  })

  it('keeps the classic list for visitors, and asks for sign-in on the rest', async () => {
    const first = await openApp(server, '/money')
    expect(await screen.findByRole('link', { name: /Add or edit in classic app/ })).toBeVisible()
    first.unmount()
    const { router } = await openApp(server, '/money/budgets')
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
  })
})
