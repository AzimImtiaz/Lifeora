import type { SupabaseClient } from '@supabase/supabase-js'
import type { PaymentMethod } from '../lib/amounts'
import { all, check } from '../lib/database'
import { addOrWait } from '../lib/waiting'

export type EntryType = 'income' | 'expense'
export interface Settings {
  currency: string
  week_starts_on: number
}
export interface Category {
  id: string
  name: string
  type: EntryType
  archived: boolean
}
export interface EntryInput {
  type: EntryType
  category_id: string | null
  amount: number
  currency: string
  occurred_on: string
  payment_method: PaymentMethod | null
  notes: string
}
export interface Entry extends EntryInput {
  id: string
  category_name: string | null
  /** Set when the income comes from Tuition, where it is managed. */
  tuition_payment_id: string | null
}
export interface Filters {
  search?: string
  type?: string
  /** A category id, or "none" for entries without one. */
  category?: string
  method?: string
  from?: string
  to?: string
}
export interface Total {
  bucket: string
  type: EntryType
  currency: string
  category_id: string | null
  category_name: string | null
  payment_method: PaymentMethod | null
  total: number
  entries: number
}
export type BudgetPeriod = 'daily' | 'weekly' | 'monthly' | 'yearly'
export interface BudgetInput {
  category_id: string | null
  period: BudgetPeriod
  amount: number
  currency: string
  alert_percent: number
}
export interface Budget extends BudgetInput {
  id: string
  category_name: string | null
  spent: number
}
export interface GoalInput {
  name: string
  target: number
  currency: string
  target_on: string | null
}
export interface Goal extends GoalInput {
  id: string
  saved: number
}
export interface SavingsEntry {
  id: string
  savings_goal_id: string
  amount: number
  saved_on: string
}

export type BillingPeriod = 'weekly' | 'monthly' | 'yearly'
/** A subscription, bill or income that repeats. */
export interface RecurringInput {
  name: string
  type: EntryType
  category_id: string | null
  amount: number
  currency: string
  billing_period: BillingPeriod
  next_due_on: string
  billing_day: number | null
  payment_method: PaymentMethod | null
}
export interface Recurring extends Omit<RecurringInput, 'next_due_on'> {
  id: string
  next_due_on: string | null
  active: boolean
}
export interface DebtInput {
  person: string
  direction: 'i_owe' | 'owed_to_me'
  amount: number
  currency: string
  started_on: string
  due_on: string | null
  notes: string
  payment_method: PaymentMethod
}
export interface Debt extends DebtInput {
  id: string
}
export interface DebtPayment {
  id: string
  debt_id: string
  amount: number
  paid_on: string
  payment_method: PaymentMethod
}

/** What somebody really had on a day. */
export interface CountInput {
  /** The three places added up. */
  amount: number
  cash: number
  bank: number
  mobile_banking: number
  currency: string
  counted_on: string
}
export interface Count {
  id: string
  amount: number
  currency: string
  counted_on: string
  /** Counts from before places were kept apart hold only the total. */
  cash: number | null
  bank: number | null
  mobile_banking: number | null
  /** What the entries since the count before do not explain. The first count has none. */
  difference: number | null
}
export type Places = Record<PaymentMethod, number>
/** Money moved from one place to another. */
export interface TransferInput {
  amount: number
  currency: string
  moved_on: string
  from_place: PaymentMethod
  to_place: PaymentMethod
}
export interface Transfer extends TransferInput {
  id: string
}
/** One month in the person's own currency. The parts are never below zero, except the difference. */
export interface Month {
  month: string
  income: number
  expense: number
  borrowed: number
  paid_back: number
  lent: number
  returned: number
  difference: number
  /** What there was at its end; unknown until money was counted once. */
  closing: number | null
}

const SAME_CATEGORY = 'You already have a category with this name.'
const SAME_BUDGET = 'You already have this budget. Edit it instead.'

/** All reads and writes for money. The database limits every one of them to the signed-in user. */
export function createMoneyApi(client: SupabaseClient) {
  const table = (name: string) => client.from(name)
  const remove = async (name: string, id: string) => void check(await table(name).delete().eq('id', id))
  return {
    settings: async () => check(await table('profiles').select('currency, week_starts_on').single()) as Settings,

    categories: () => all<Category>((from, to) => table('money_categories').select('id, name, type, archived').order('name').order('id').range(from, to)),
    addCategories: async (input: Pick<Category, 'name' | 'type'>[]) => void check(await table('money_categories').insert(input), SAME_CATEGORY),
    updateCategory: async (id: string, input: Partial<Pick<Category, 'name' | 'archived'>>) => void check(await table('money_categories').update(input).eq('id', id), SAME_CATEGORY),
    removeCategory: (id: string) => remove('money_categories', id),

    /** Newest first. */
    entries: ({ search, type, category, method, from, to }: Filters, limit?: number) =>
      all<Entry>((first, last) => {
        let query = table('money_history').select('id, type, category_id, category_name, amount, currency, occurred_on, payment_method, notes, tuition_payment_id')
        // Backslashes make the wildcard characters match themselves.
        if (search) query = query.ilike('search_text', `%${search.replace(/[\\%_]/g, '\\$&')}%`)
        if (type) query = query.eq('type', type)
        if (category) query = category === 'none' ? query.is('category_id', null) : query.eq('category_id', category)
        if (method) query = query.eq('payment_method', method)
        if (from) query = query.gte('occurred_on', from)
        if (to) query = query.lte('occurred_on', to)
        return query.order('occurred_on', { ascending: false }).order('created_at', { ascending: false }).order('id').range(first, last)
      }, limit),
    addEntry: (input: EntryInput) => addOrWait(client, 'transactions', input),
    updateEntry: async (id: string, input: EntryInput) => void check(await table('transactions').update(input).eq('id', id)),
    removeEntry: (id: string) => remove('transactions', id),

    totals: (from_day: string, to_day: string, by_month: boolean) =>
      all<Total>((from, to) =>
        client
          .rpc('money_totals', { from_day, to_day, by_month })
          .order('bucket')
          .order('type')
          .order('currency')
          .order('category_id')
          .order('payment_method')
          .range(from, to),
      ),

    months: (to_day: string) => all<Month>((from, to) => client.rpc('money_months', { to_day }).order('month').range(from, to)),
    counts: () => all<Count>((from, to) => table('money_count_status').select('id, amount, currency, counted_on, difference, cash, bank, mobile_banking').order('counted_on', { ascending: false }).order('created_at', { ascending: false }).order('id').range(from, to)),
    addCount: async (input: CountInput) => void check(await table('money_counts').insert(input)),
    /** What there is in each place; nothing until they were counted apart. */
    places: async (to_day: string) => {
      const rows = check(await client.rpc('money_places', { to_day })) as { place: PaymentMethod; amount: number }[]
      return rows.length ? (Object.fromEntries(rows.map(({ place, amount }) => [place, amount])) as Places) : undefined
    },
    transfers: (limit: number) => all<Transfer>((from, to) => table('money_transfers').select('id, amount, currency, moved_on, from_place, to_place').order('moved_on', { ascending: false }).order('created_at', { ascending: false }).order('id').range(from, to), limit),
    addTransfer: async (input: TransferInput) => void check(await table('money_transfers').insert(input)),
    removeTransfer: (id: string) => remove('money_transfers', id),
    removeCount: (id: string) => remove('money_counts', id),

    budgets: async (on_day: string) => check(await client.rpc('budget_status', { on_day })) as Budget[],
    addBudget: async (input: BudgetInput) => void check(await table('budgets').insert(input), SAME_BUDGET),
    updateBudget: async (id: string, input: BudgetInput) => void check(await table('budgets').update(input).eq('id', id), SAME_BUDGET),
    removeBudget: (id: string) => remove('budgets', id),

    goals: () => all<Goal>((from, to) => table('savings_status').select('id, name, target, currency, target_on, saved').order('name').order('id').range(from, to)),
    addGoal: async (input: GoalInput) => void check(await table('savings_goals').insert(input)),
    updateGoal: async (id: string, input: GoalInput) => void check(await table('savings_goals').update(input).eq('id', id)),
    removeGoal: (id: string) => remove('savings_goals', id),
    savings: () =>
      all<SavingsEntry>((from, to) => table('savings_entries').select('id, savings_goal_id, amount, saved_on').order('saved_on', { ascending: false }).order('id').range(from, to)),
    addSavings: async (input: Omit<SavingsEntry, 'id'>) => void check(await table('savings_entries').insert(input)),
    removeSavings: (id: string) => remove('savings_entries', id),

    recurring: () =>
      all<Recurring>((from, to) =>
        table('subscriptions').select('id, name, type, category_id, amount, currency, billing_period, next_due_on, billing_day, payment_method, active').order('next_due_on').order('name').order('id').range(from, to),
      ),
    addRecurring: async (input: RecurringInput) => void check(await table('subscriptions').insert(input)),
    updateRecurring: async (id: string, input: Partial<RecurringInput> & { active?: boolean }) => void check(await table('subscriptions').update(input).eq('id', id)),
    removeRecurring: (id: string) => remove('subscriptions', id),
    /** Adds the transaction and moves on to the next date in one step. */
    recordRecurring: async (item: string, expected: string, paid_on: string) => void check(await client.rpc('record_recurring', { item, expected, paid_on })),

    debts: () => all<Debt>((from, to) => table('debts').select('id, person, direction, amount, currency, started_on, due_on, notes, payment_method').order('due_on').order('person').order('id').range(from, to)),
    addDebt: async (input: DebtInput) => void check(await table('debts').insert(input)),
    updateDebt: async (id: string, input: DebtInput) => void check(await table('debts').update(input).eq('id', id)),
    removeDebt: (id: string) => remove('debts', id),
    debtPayments: () => all<DebtPayment>((from, to) => table('debt_payments').select('id, debt_id, amount, paid_on, payment_method').order('paid_on', { ascending: false }).order('id').range(from, to)),
    addDebtPayment: async (input: Omit<DebtPayment, 'id'>) => void check(await table('debt_payments').insert(input)),
    removeDebtPayment: (id: string) => remove('debt_payments', id),
  }
}

export type MoneyApi = ReturnType<typeof createMoneyApi>
