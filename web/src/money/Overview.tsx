import { TriangleAlert, Wallet } from 'lucide-react'
import { useCallback } from 'react'
import { Link } from 'react-router'
import { useAsked } from '../components/Phone'
import { RemoteView } from '../components/RemoteView'
import { Card, Figures, Meter } from '../components/ui'
import { formatMonth, sum } from '../lib/amounts'
import { formatMoney } from '../lib/format'
import { rangeOf } from '../lib/period'
import { useRemote } from '../lib/useRemote'
import { useToday } from '../lib/useToday'
import type { Budget, EntryType, Month, Places, Total } from './api'
import { CountButton } from './CountButton'
import { PlaceFigures } from './PlaceFigures'
import { AddEntryButton, EntryList } from './EntryList'
import { useMoney } from './MoneyLayout'
import { groupTotals, loansOf } from './shared'

const LATEST = 5
const TOP = 4

export function MoneyOverview() {
  const { api } = useMoney()
  const today = useToday()
  const adding = useAsked('add')
  const remote = useRemote(
    useCallback(async () => {
      const now = rangeOf('month', today, 0)
      const before = rangeOf('month', today, 0, -1)
      const [settings, categories, totals, previous, latest, budgets, months, places] = await Promise.all([
        api.settings(),
        api.categories(),
        api.totals(now.from, now.to, true),
        api.totals(before.from, before.to, true),
        // One more than is shown tells whether the last day is complete.
        api.entries({}, LATEST + 1),
        // The page is useful without the warnings.
        api.budgets(today).catch((): Budget[] => []),
        api.months(today).catch((): undefined => undefined),
        api.places(today).catch((): undefined => undefined),
      ])
      return { settings, categories, totals, previous, latest, budgets, months, places }
    }, [api, today]),
  )
  return (
    <RemoteView remote={remote}>
      {({ settings, categories, totals, previous, latest, budgets, months, places }) => {
        const used = new Set(totals.map((row) => row.currency))
        const currency = used.size && !used.has(settings.currency) ? ([...used].sort()[0] ?? settings.currency) : settings.currency
        const amountOf = (rows: Total[], type: EntryType, of = currency) => sum(rows.filter((row) => row.type === type && row.currency === of).map((row) => row.total))
        const show = (amount: number) => formatMoney(amount, currency)
        const month = currency === settings.currency ? months?.find((row) => row.month.slice(0, 7) === today.slice(0, 7)) : undefined
        const loans = month ? loansOf(month) : 0
        const income = amountOf(totals, 'income')
        const expenses = amountOf(totals, 'expense')
        const left = sum([income, -expenses, loans])
        const change = sum([expenses, -amountOf(previous, 'expense')])
        const others = [...used].filter((code) => code !== currency).sort()
        const byCategory = groupTotals(
          totals.filter((row) => row.type === 'expense' && row.currency === currency),
          (row) => row.category_name ?? 'No category',
        )
        return (
          <div className="stack">
            <BudgetWarning budgets={budgets} />
            <Card title={formatMonth(today)} className="month-card">
              <p className="left-over">
                <span>{left >= 0 ? 'Left this month' : 'More went out than came in'}</span>
                <strong>{show(Math.abs(left))}</strong>
              </p>
              <Figures figures={[['Income', show(income)], ['Expenses', show(expenses)], ...(loans === 0 ? [] : [['Loans', `${loans > 0 ? '+' : ''}${show(loans)}`] as [string, string]])]} />
              {others.map((code) => (
                <p key={code} className="muted">{`Also ${formatMoney(amountOf(totals, 'income', code), code)} in and ${formatMoney(amountOf(totals, 'expense', code), code)} out`}</p>
              ))}
              {change !== 0 && <p className="muted">{`${show(Math.abs(change))} ${change > 0 ? 'more' : 'less'} spent than last month`}</p>}
            </Card>
            <div className="quick-links">
              <AddEntryButton type="expense" startOpen={adding} categories={categories} currency={settings.currency} onChange={remote.reload} />
              <AddEntryButton type="income" categories={categories} currency={settings.currency} onChange={remote.reload} />
            </div>
            {months && <SavingsLine months={months} places={places} currency={settings.currency} onChange={remote.reload} />}
            <div className="columns">
              <Card title="Latest entries" aside={latest.length > 0 && <Link to="/money/transactions">See all</Link>}>
                {latest.length ? <EntryList entries={latest.slice(0, LATEST)} more={latest.length > LATEST} categories={categories} onChange={remote.reload} /> : <p className="muted">Nothing yet. Add what you spent or received.</p>}
              </Card>
              <Card title="Where it went this month" aside={<Link to="/money/reports">Reports</Link>}>
                {byCategory.slice(0, TOP).map((row) => (
                  <Meter key={row.name} label={row.name} value={`${show(row.amount)} · ${row.share}%`} percent={row.share} />
                ))}
                {!byCategory.length && <p className="muted">Nothing spent yet this month.</p>}
              </Card>
            </div>
          </div>
        )
      }}
    </RemoteView>
  )
}

/** What all months together left, in one line that leads to them. The month above starts at zero. */
function SavingsLine({ months, places, currency, onChange }: { months: Month[]; places: Places | undefined; currency: string; onChange: () => void }) {
  const today = useToday()
  const now = months.at(-1)?.closing ?? null
  return (
    <div className="alert money-now">
      <Wallet aria-hidden="true" />
      <span>
        <span>{now === null ? 'How much have you saved so far?' : 'Total savings'}</span>
        {now !== null && <strong>{formatMoney(now, currency)}</strong>}
      </span>
      {now === null ? <CountButton label="Enter it" className="small-button" expected={null} currency={currency} today={today} onChange={onChange} /> : <Link to="/money/months">Month by month</Link>}
      {places && <PlaceFigures places={places} currency={currency} />}
    </div>
  )
}

/** One line for all budgets: the one that is used up the most, and how many others need a look. */
function BudgetWarning({ budgets }: { budgets: Budget[] }) {
  const close = budgets.filter((budget) => budget.spent * 100 >= budget.amount * budget.alert_percent).sort((a, b) => b.spent / b.amount - a.spent / a.amount)
  const [first] = close
  return (
    <div className="alerts" role="status">
      {first && (
        <p className={first.spent > first.amount ? 'alert over' : 'alert'}>
          <TriangleAlert aria-hidden="true" />
          <span>{warningOf(first)}</span>
          <Link to="/money/budgets">{close.length > 1 ? `${close.length - 1} more` : 'Budgets'}</Link>
        </p>
      )}
    </div>
  )
}

function warningOf({ category_name, spent, amount, currency }: Budget) {
  const left = sum([amount, -spent])
  return `${category_name ?? 'All spending'}: ${left < 0 ? `${formatMoney(-left, currency)} over budget` : `${formatMoney(left, currency)} left`}`
}
