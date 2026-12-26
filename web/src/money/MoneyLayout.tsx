import type { SupabaseClient } from '@supabase/supabase-js'
import { TriangleAlert } from 'lucide-react'
import { useCallback, useMemo } from 'react'
import { Link, Navigate, Outlet, useLocation, useOutletContext } from 'react-router'
import { useAuth } from '../auth/context'
import { Tabs } from '../components/Tabs'
import { PageHeader } from '../components/ui'
import { useClassicData } from '../data/useClassicData'
import { formatMoney } from '../lib/format'
import { useRemote } from '../lib/useRemote'
import { useToday } from '../lib/useToday'
import { MODULES } from '../modules'
import { ModulePage } from '../pages/ModulePage'
import { createMoneyApi, type Budget, type MoneyApi } from './api'

const TABS = [
  { to: '/money', label: 'Overview' },
  { to: '/money/transactions', label: 'Transactions' },
  { to: '/money/budgets', label: 'Budgets' },
  { to: '/money/savings', label: 'Savings' },
  { to: '/money/categories', label: 'Categories' },
]
const CLASSIC = MODULES.find((module) => module.id === 'money')

/** Entries saved in the classic app, which stay readable with or without an account. */
export const ClassicMoney = () => CLASSIC && <ModulePage module={CLASSIC} />

export function MoneyLayout() {
  const auth = useAuth()
  const { pathname, search } = useLocation()
  if (auth.status === 'signedIn') return <Money key={auth.user.id} client={auth.client} />
  if (auth.status === 'loading') return <p role="status">Loading</p>
  if (pathname.replace(/\/$/, '') !== '/money') return <Navigate to="/login" replace state={{ from: pathname + search }} />
  return (
    <>
      <ClassicMoney />
      {auth.status === 'signedOut' && (
        <p className="after-list">
          <Link to="/login" state={{ from: '/money' }}>
            Sign in
          </Link>{' '}
          to add entries here, set budgets and see reports.
        </p>
      )}
    </>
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
  const classic = useClassicData()
  const budgets = useRemote(useCallback(() => api.budgets(today), [api, today]))
  const alerts = (budgets.data ?? []).filter((budget) => budget.spent * 100 >= budget.amount * budget.alert_percent)
  const context: MoneyContext = { api, refreshAlerts: budgets.reload }
  return (
    <>
      <PageHeader title="Money" summary="Income, expenses, budgets and savings." />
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
      {classic.status === 'ready' && classic.data.transactions.length > 0 && (
        <p className="after-list">
          Entries from the classic app are kept separately. <Link to="/money/classic">View them</Link>
        </p>
      )}
    </>
  )
}

function alertText({ category_name, period, spent, amount, currency }: Budget) {
  const name = `${category_name ?? 'All spending'}, ${period} budget`
  const limit = formatMoney(amount, currency)
  return spent > amount ? `${name}: over the ${limit} limit by ${formatMoney(Math.round((spent - amount) * 100) / 100, currency)}.` : `${name}: ${formatMoney(spent, currency)} of ${limit} used.`
}
