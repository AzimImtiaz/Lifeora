import type { SupabaseClient } from '@supabase/supabase-js'
import { useMemo } from 'react'
import { Outlet, useOutletContext } from 'react-router'
import { AccountModule, ClassicNote } from '../components/AccountModule'
import { Tabs } from '../components/Tabs'
import { PageHeader } from '../components/ui'
import { createMoneyApi, type MoneyApi } from './api'

/** Four doors for nine pages. Two of them hold a pair, and `also` names the pages that belong to a door. */
const TABS = [
  { to: '/money', label: 'Overview', also: ['/money/months', '/money/reports'] },
  { to: '/money/transactions', label: 'Entries', also: ['/money/categories'] },
  { to: '/money/recurring', label: 'Bills, debts', also: ['/money/debts'] },
  { to: '/money/budgets', label: 'Budgets', also: ['/money/savings'] },
]
export const REPORTS = [
  { to: '/money/months', label: 'Month by month' },
  { to: '/money/reports', label: 'Charts' },
]
export const BILLS_AND_DEBTS = [
  { to: '/money/recurring', label: 'Bills' },
  { to: '/money/debts', label: 'Debts' },
]
export const BUDGETS_AND_SAVINGS = [
  { to: '/money/budgets', label: 'Budgets' },
  { to: '/money/savings', label: 'Savings' },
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
}
export const useMoney = () => useOutletContext<MoneyContext>()

function Money({ client }: { client: SupabaseClient }) {
  const context = useMemo((): MoneyContext => ({ api: createMoneyApi(client) }), [client])
  return (
    <>
      <PageHeader title="Money" summary="Income, expenses, budgets, savings and debts." />
      <Tabs label="Money" tabs={TABS} />
      <Outlet context={context} />
      <ClassicNote id="money" />
    </>
  )
}
