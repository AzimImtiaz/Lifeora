import { PiggyBank, Plus } from 'lucide-react'
import { useCallback } from 'react'
import { ConfirmButton, ModalButton } from '../components/Modal'
import { RowActions } from '../components/Phone'
import { RemoteView } from '../components/RemoteView'
import { SubTabs } from '../components/Tabs'
import { Card, EmptyState, Meter } from '../components/ui'
import { sum } from '../lib/amounts'
import { formatDate, formatMoney } from '../lib/format'
import { useRemote } from '../lib/useRemote'
import { useToday } from '../lib/useToday'
import type { Goal, SavingsEntry } from './api'
import { GoalForm, SavingsForm } from './forms'
import { BUDGETS_AND_SAVINGS, useMoney } from './MoneyLayout'

const SHOWN = 5

export function Savings() {
  const { api } = useMoney()
  const remote = useRemote(
    useCallback(async () => {
      const [goals, entries, settings] = await Promise.all([api.goals(), api.savings(), api.settings()])
      return { goals, currency: settings.currency, entries: Map.groupBy(entries, (entry) => entry.savings_goal_id) }
    }, [api]),
  )
  return (
    <RemoteView remote={remote}>
      {({ goals, entries, currency }) => (
        <div className="stack">
          <div className="toolbar">
            <SubTabs label="Budgets and savings" tabs={BUDGETS_AND_SAVINGS} />
            <ModalButton
              className="button primary push"
              title="Add savings goal"
              label={
                <>
                  <Plus aria-hidden="true" />
                  Add goal
                </>
              }
            >
              {(close) => (
                <GoalForm
                  currency={currency}
                  onSave={async (input) => {
                    await api.addGoal(input)
                    close()
                    remote.reload()
                  }}
                />
              )}
            </ModalButton>
          </div>
          {goals.length ? (
            <div className="columns">
              {goals.map((goal) => (
                <GoalCard key={goal.id} goal={goal} entries={entries.get(goal.id) ?? []} onChange={remote.reload} />
              ))}
            </div>
          ) : (
            <EmptyState icon={PiggyBank} title="No savings goals yet">
              Add a goal with a target amount, then record what you put aside.
            </EmptyState>
          )}
          <p className="muted">Savings are tracked separately and do not change your income or expenses.</p>
        </div>
      )}
    </RemoteView>
  )
}

function GoalCard({ goal, entries, onChange }: { goal: Goal; entries: SavingsEntry[]; onChange: () => void }) {
  const { api } = useMoney()
  const today = useToday()
  const left = sum([goal.target, -goal.saved])
  const done = async (work: Promise<void>, close?: () => void) => {
    await work
    close?.()
    onChange()
  }
  const late = left > 0 && goal.target_on !== null && goal.target_on < today
  return (
    <Card
      title={goal.name}
      aside={
        <RowActions name={goal.name}>
          {goal.saved > 0 && (
            <ModalButton className="small-button" label="Withdraw" ariaLabel={`Withdraw: ${goal.name}`} title={`Withdraw from ${goal.name}`}>
              {(close) => (
                <SavingsForm
                  label="Withdraw"
                  currency={goal.currency}
                  today={today}
                  onSave={({ amount, saved_on }) => done(api.addSavings({ amount: -amount, saved_on, savings_goal_id: goal.id }), close)}
                />
              )}
            </ModalButton>
          )}
          <ModalButton className="small-button" label="Edit" ariaLabel={`Edit goal: ${goal.name}`} title="Edit savings goal">
            {(close) => <GoalForm goal={goal} currency={goal.currency} onSave={(input) => done(api.updateGoal(goal.id, input), close)} />}
          </ModalButton>
          <ConfirmButton
            className="small-button"
            label="Delete"
            ariaLabel={`Delete goal: ${goal.name}`}
            title="Delete savings goal"
            message={`“${goal.name}” and its savings history will be deleted. This cannot be undone.`}
            onConfirm={() => done(api.removeGoal(goal.id))}
          />
        </RowActions>
      }
    >
      <Meter
        label="Saved"
        value={`${formatMoney(goal.saved, goal.currency)} of ${formatMoney(goal.target, goal.currency)}`}
        percent={Math.min(100, Math.floor((goal.saved / goal.target) * 100))}
      />
      <p className={late ? 'status-text late' : 'status-text'}>
        {left > 0 ? `${formatMoney(left, goal.currency)} to go` : 'Target reached'}
        {left > 0 && goal.target_on && `, ${late ? 'was due' : 'due'} ${formatDate(goal.target_on)}`}
      </p>
      <div className="actions spaced">
        <ModalButton label="Add money" ariaLabel={`Add money: ${goal.name}`} title={`Add to ${goal.name}`}>
          {(close) => <SavingsForm label="Add money" currency={goal.currency} today={today} onSave={(input) => done(api.addSavings({ ...input, savings_goal_id: goal.id }), close)} />}
        </ModalButton>
      </div>
      {entries.length > 0 && (
        <details className="history">
          <summary>{`History, ${entries.length}`}</summary>
          <ul className="records">
            {entries.slice(0, SHOWN).map((entry) => {
              const amount = formatMoney(Math.abs(entry.amount), goal.currency)
              const name = `${entry.amount > 0 ? 'Added' : 'Withdrew'} ${amount}`
              return (
                <li key={entry.id}>
                  <div>
                    <strong>{name}</strong>
                    <span>{formatDate(entry.saved_on)}</span>
                  </div>
                  <ConfirmButton
                    className="small-button"
                    label="Delete"
                    ariaLabel={`Delete: ${name}, ${formatDate(entry.saved_on)}`}
                    title="Delete savings entry"
                    message={`“${name}” on ${formatDate(entry.saved_on)} will be deleted.`}
                    onConfirm={() => done(api.removeSavings(entry.id))}
                  />
                </li>
              )
            })}
          </ul>
          {entries.length > SHOWN && <p className="muted">{`Showing the latest ${SHOWN} of ${entries.length}.`}</p>}
        </details>
      )}
    </Card>
  )
}
