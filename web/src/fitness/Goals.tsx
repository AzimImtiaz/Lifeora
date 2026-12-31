import { Plus, Target } from 'lucide-react'
import { useState } from 'react'
import { ConfirmButton, ModalButton } from '../components/Modal'
import { RowActions } from '../components/Phone'
import { Segments } from '../components/Tabs'
import { Card, EmptyState, Failure, Meter } from '../components/ui'
import { formatDate } from '../lib/format'
import { dayCount } from '../lib/period'
import { useAction } from '../lib/useAction'
import { useToday } from '../lib/useToday'
import type { Goal, GoalStatus } from './api'
import { useFitness } from './FitnessLayout'
import { GoalForm, METRICS } from './forms'
import { GOAL_STATUSES, count, progressOf } from './shared'

function deadline(goal: Goal, today: string) {
  if (!goal.ends_on) return { late: false, text: 'No target date' }
  const left = dayCount(today, goal.ends_on)
  const late = goal.status === 'active' && left < 0
  return { late, text: `${formatDate(goal.ends_on)}${goal.status !== 'active' ? '' : late ? ', passed' : left ? `, ${count(left, 'day')} left` : ', today'}` }
}

export function Goals() {
  const { api, data, refresh } = useFitness()
  const today = useToday()
  const [status, setStatus] = useState<GoalStatus>('active')
  const { busy, failure, run } = useAction()
  const goals = data.goals.filter((goal) => goal.status === status)
  return (
    <div className="stack">
      <div className="toolbar">
        <Segments label="Goals shown" options={GOAL_STATUSES} value={status} onChange={setStatus} />
        <ModalButton
          className="button primary push"
          title="Add goal"
          label={
            <>
              <Plus aria-hidden="true" />
              Add goal
            </>
          }
        >
          {(close) => (
            <GoalForm
              data={data}
              today={today}
              onSave={async (input) => {
                await api.addGoal(input)
                close()
                setStatus('active')
                refresh()
              }}
            />
          )}
        </ModalButton>
      </div>
      <Failure>{failure}</Failure>
      {goals.length ? (
        <div className="card-grid">
          {goals.map((goal) => {
            const progress = progressOf(goal, data, today)
            const due = deadline(goal, today)
            return (
              <Card key={goal.id} title={goal.title}>
                <p className={due.late ? 'status-text late card-line' : 'status-text card-line'}>{`${METRICS[goal.metric]} · ${due.text}`}</p>
                <Meter label="Progress" value={goal.status === 'achieved' ? 'Achieved' : `${progress.percent}%`} percent={goal.status === 'achieved' ? 100 : progress.percent} />
                <p className="muted">{progress.text}</p>
                <div className="spaced">
                  <RowActions
                    name={goal.title}
                    main={goal.status === 'active' && progress.reached && (
                      <button
                        className="button primary"
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          run(async () => {
                            await api.updateGoal(goal.id, { status: 'achieved' })
                            refresh()
                          })
                        }
                      >
                        Mark as achieved
                      </button>
                    )}
                  >
                    <ModalButton label="Edit" ariaLabel={`Edit goal: ${goal.title}`} title="Edit goal">
                      {(close) => (
                        <GoalForm
                          goal={goal}
                          data={data}
                          today={today}
                          onSave={async (input) => {
                            await api.updateGoal(goal.id, input)
                            close()
                            refresh()
                          }}
                        />
                      )}
                    </ModalButton>
                    <ConfirmButton
                      className="button danger"
                      label="Delete"
                      ariaLabel={`Delete goal: ${goal.title}`}
                      title="Delete goal"
                      message={`${goal.title} will be deleted. This cannot be undone.`}
                      onConfirm={async () => {
                        await api.removeGoal(goal.id)
                        refresh()
                      }}
                    />
                  </RowActions>
                </div>
              </Card>
            )
          })}
        </div>
      ) : (
        <EmptyState icon={Target} title={status === 'active' ? 'No active goals' : `No ${GOAL_STATUSES[status].toLowerCase()} goals`}>
          {status === 'active' ? 'Set a target for your weight, an exercise or how often you train.' : 'Goals with this status appear here.'}
        </EmptyState>
      )}
    </div>
  )
}
