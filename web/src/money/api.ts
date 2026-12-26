import type { SupabaseClient } from '@supabase/supabase-js'
import type { PaymentMethod } from '../lib/amounts'
import { all, check } from '../lib/database'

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
    addEntry: async (input: EntryInput) => void check(await table('transactions').insert(input)),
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
  }
}

export type MoneyApi = ReturnType<typeof createMoneyApi>
