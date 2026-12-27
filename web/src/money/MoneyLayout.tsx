import type { SupabaseClient } from '@supabase/supabase-js'
import { TriangleAlert } from 'lucide-react'
import { useCallback, useMemo } from 'react'
import { Link, Outlet, useOutletContext } from 'react-router'
import { AccountModule, ClassicNote } from '../components/AccountModule'
import { Tabs } from '../components/Tabs'
import { PageHeader } from '../components/ui'
import { formatMoney } from '../lib/format'
import { useRemote } from '../lib/useRemote'
import { useToday } from '../lib/useToday'
import { createMoneyApi, type Budget, type MoneyApi } from './api'

const TABS = [
  { to: '/money', label: 'Overview' },
  { to: '/money/transactions', label: 'Transactions' },
  { to: '/money/recurring', label: 'Recurring' },
  { to: '/money/budgets', label: 'Budgets' },
  { to: '/money/savings', label: 'Savings' },
  { to: '/money/debts', label: 'Debts' },
  { to: '/money/categories', label: 'Categories' },
]

export function MoneyLayout() {
  return (
    <AccountModule id="money" invitation="to add entries here, set budgets and see reports.">
      {(client) => <Money client={client} />}
    </AccountModule>
  )
}

interface MoneyContext {
  api: MoneyApi
  /** Call after changing entries or budgets, so the budget alerts stay right. */
  refreshAlerts: () => void
}
export const useMoney = () => useOutletContext<MoneyContext>()

function Money({ client }: { client: SupabaseClient }) {
  const api = useMemo(() => createMoneyApi(client), [client])
  const today = useToday()
  const budgets = useRemote(useCallback(() => api.budgets(today), [api, today]))
  const alerts = (budgets.data ?? []).filter((budget) => budget.spent * 100 >= budget.amount * budget.alert_percent)
  const context: MoneyContext = { api, refreshAlerts: budgets.reload }
  return (
    <>
      <PageHeader title="Money" summary="Income, expenses, budgets, savings and debts." />
      <Tabs label="Money" tabs={TABS} />
      <div className="alerts" role="status">
        {alerts.map((budget) => (
          <p key={budget.id} className={budget.spent > budget.amount ? 'alert over' : 'alert'}>
            <TriangleAlert aria-hidden="true" />
            <span>{alertText(budget)}</span>
            <Link to="/money/budgets">Budgets</Link>
          </p>
        ))}
      </div>
      <Outlet context={context} />
      <ClassicNote id="money" />
    </>
  )
}

function alertText({ category_name, period, spent, amount, currency }: Budget) {
  const name = `${category_name ?? 'All spending'}, ${period} budget`
  const limit = formatMoney(amount, currency)
  return spent > amount ? `${name}: over the ${limit} limit by ${formatMoney(Math.round((spent - amount) * 100) / 100, currency)}.` : `${name}: ${formatMoney(spent, currency)} of ${limit} used.`
}
