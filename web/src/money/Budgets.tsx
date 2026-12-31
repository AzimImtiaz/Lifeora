import { Plus, Target } from 'lucide-react'
import { useCallback, useState } from 'react'
import { FoldCard, RowActions } from '../components/Phone'
import { ConfirmButton, ModalButton } from '../components/Modal'
import { RemoteView } from '../components/RemoteView'
import { SubTabs } from '../components/Tabs'
import { Card, EmptyState, Meter } from '../components/ui'
import { formatMonth, monthOf, sum } from '../lib/amounts'
import { formatMoney } from '../lib/format'
import { useRemote } from '../lib/useRemote'
import { useToday } from '../lib/useToday'
import type { Budget, BudgetPeriod } from './api'
import { BUDGET_PERIODS, BudgetForm } from './forms'
import { BUDGETS_AND_SAVINGS, useMoney } from './MoneyLayout'
import { rangeOf } from '../lib/period'

const HEADINGS: Record<BudgetPeriod, string> = { daily: 'Day', weekly: 'Week', monthly: 'Month', yearly: 'Year' }

export function Budgets() {
  const { api } = useMoney()
  const today = useToday()
  const [month, setMonth] = useState(() => monthOf(today))
  const isNow = month === monthOf(today)
  // Another month is judged as it stood on its last day.
  const day = isNow ? today : rangeOf('month', month, 0).to
  const remote = useRemote(
    useCallback(async () => {
      const [budgets, categories, settings] = await Promise.all([api.budgets(day), api.categories(), api.settings()])
      return { budgets, categories, settings }
    }, [api, day]),
  )
  const done = async (work: Promise<void>, close?: () => void) => {
    await work
    close?.()
    remote.reload()
  }
  return (
    <div className="stack">
      <div className="toolbar">
        <SubTabs label="Budgets and savings" tabs={BUDGETS_AND_SAVINGS} />
        {remote.data && (
          <ModalButton
            className="button primary push"
            title="Add budget"
            label={
              <>
                <Plus aria-hidden="true" />
                Add budget
              </>
            }
          >
            {(close) => remote.data && <BudgetForm categories={remote.data.categories} currency={remote.data.settings.currency} onSave={(input) => done(api.addBudget(input), close)} />}
          </ModalButton>
        )}
      </div>
      <RemoteView remote={remote}>
        {({ budgets, categories }) => {
          // Only monthly budgets describe a whole past month.
          const shown = isNow ? budgets : budgets.filter((budget) => budget.period === 'monthly')
          if (!shown.length) {
            return (
              <EmptyState icon={Target} title={budgets.length ? 'No monthly budgets' : 'No budgets yet'}>
                Set a limit for all spending or for one category. LIFEORA warns you as you get close.
              </EmptyState>
            )
          }
          return (Object.keys(BUDGET_PERIODS) as BudgetPeriod[]).map((period) => {
            const group = shown.filter((budget) => budget.period === period)
            if (!group.length) return null
            return (
              <Card key={period} title={isNow ? `This ${HEADINGS[period].toLowerCase()}`.replace('This day', 'Today') : formatMonth(month)}>
                <ul className="records">
                  {group.map((budget) => {
                    const name = budget.category_name ?? 'All spending'
                    return (
                      <li key={budget.id} className="budget-row">
                        <div>
                          <Meter
                            label={name}
                            value={`${formatMoney(budget.spent, budget.currency)} of ${formatMoney(budget.amount, budget.currency)}`}
                            percent={Math.min(100, Math.round((budget.spent / budget.amount) * 100))}
                            over={budget.spent > budget.amount}
                          />
                          <span className={budget.spent > budget.amount ? 'status-text late' : 'status-text'}>{statusOf(budget)}</span>
                        </div>
                        <RowActions name={name}>
                          <ModalButton className="small-button" label="Edit" ariaLabel={`Edit ${period} budget: ${name}`} title="Edit budget">
                            {(close) => <BudgetForm budget={budget} categories={categories} currency={budget.currency} onSave={(input) => done(api.updateBudget(budget.id, input), close)} />}
                          </ModalButton>
                          <ConfirmButton
                            className="small-button"
                            label="Delete"
                            ariaLabel={`Delete ${period} budget: ${name}`}
                            title="Delete budget"
                            message={`The ${period} budget for ${budget.category_name ?? 'all spending'} will be deleted. Your entries are kept.`}
                            onConfirm={() => done(api.removeBudget(budget.id))}
                          />
                        </RowActions>
                      </li>
                    )
                  })}
                </ul>
              </Card>
            )
          })
        }}
      </RemoteView>
      <FoldCard title="Look at another month" hint={isNow ? undefined : formatMonth(month)}>
        <div className="toolbar">
          <label>
            Month
            <input type="month" value={month.slice(0, 7)} onChange={(event) => /^\d{4}-\d{2}$/.test(event.target.value) && setMonth(`${event.target.value}-01`)} />
          </label>
        </div>
      </FoldCard>
      <p className="muted">A budget repeats every period. Changing its limit also changes how earlier periods are shown.</p>
    </div>
  )
}

function statusOf({ amount, spent, currency, alert_percent }: Budget) {
  const left = sum([amount, -spent])
  if (left < 0) return `Over by ${formatMoney(-left, currency)}`
  return `${formatMoney(left, currency)} left${spent * 100 >= amount * alert_percent ? ', close to the limit' : ''}`
}
