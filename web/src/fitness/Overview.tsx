import { Check, Dumbbell, Play } from 'lucide-react'
import { Link } from 'react-router'
import { FoldCard } from '../components/Phone'
import { Card, EmptyState, Figures, Meter } from '../components/ui'
import { formatDate, formatMinutes, formatNumber, fromKey } from '../lib/format'
import { daysBetween, rangeOf } from '../lib/period'
import { readStorage } from '../lib/storage'
import { useToday } from '../lib/useToday'
import { draftKey, parseDraft } from './draft'
import { useFitness } from './FitnessLayout'
import { WorkoutList } from './fitness-ui'
import { completedOf, count, formatBest, latestOf, minutesOf, progressOf, recordsOf, volumeOf, within } from './shared'

export function FitnessOverview() {
  const { data, userId } = useFitness()
  const today = useToday()
  const week = rangeOf('week', today, data.weekStartsOn)
  const done = within(completedOf(data.workouts), week)
  const plans = data.plans.filter((plan) => !plan.archived)
  const plansOn = (day: string) => plans.filter((plan) => plan.weekdays.includes(fromKey(day).getDay()))
  const draft = parseDraft(readStorage(draftKey), userId)
  const weight = latestOf(data.measurements, 'weight_kg')
  const goals = data.goals.filter((goal) => goal.status === 'active').slice(0, 3)
  const records = recordsOf(data).slice(0, 5)
  return (
    <div className="stack">
      {draft && (
        <p className="alert running">
          <Dumbbell aria-hidden="true" />
          <span>{`Unfinished workout: ${draft.name || 'no name yet'}`}</span>
          <Link to="/fitness/log">Continue</Link>
        </p>
      )}
      <div className="columns">
        <Card title="Today">
          {plansOn(today).length ? (
            <ul className="records">
              {plansOn(today).map((plan) => (
                <li key={plan.id}>
                  <div>
                    <strong>{plan.name}</strong>
                    <span>{done.some((workout) => workout.performed_on === today && workout.plan_id === plan.id) ? 'Completed today' : count(plan.exercises.length, 'exercise')}</span>
                  </div>
                  <Link className="button primary" to={`/fitness/log?plan=${plan.id}`} aria-label={`Start ${plan.name}`}>
                    <Play aria-hidden="true" />
                    Start
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">{plans.length ? 'No workout is planned for today.' : 'Make a plan to see your workouts here.'}</p>
          )}
          <div className="actions spaced">
            <Link className="button" to="/fitness/log">
              Log a workout
            </Link>
            <Link className="button" to="/fitness/body?add=1">
              Add weight
            </Link>
            <Link className="button" to="/fitness/plans">
              Plans
            </Link>
          </div>
        </Card>
        <Card title="This week">
          <Figures
            figures={[
              ['Workouts', done.length],
              ['Time', formatMinutes(minutesOf(done))],
              ['Weight lifted', `${formatNumber(volumeOf(within(data.history, week)))} kg`],
              ['Body weight', weight ? `${formatNumber(weight.value)} kg` : 'Not recorded'],
            ]}
          />
        </Card>
      </div>
      <FoldCard title="Weekly schedule">
        <ul className="week-strip">
          {daysBetween(week.from, week.to).map((day) => {
            const names = plansOn(day).map((plan) => plan.name)
            const trained = done.some((workout) => workout.performed_on === day)
            return (
              <li key={day} className={day === today ? 'current' : undefined}>
                <strong>{formatDate(day, { weekday: 'short', day: 'numeric' })}</strong>
                <span>{names.length ? names.join(', ') : 'Rest'}</span>
                {trained && (
                  <span className="trained">
                    <Check aria-hidden="true" />
                    Trained
                  </span>
                )}
              </li>
            )
          })}
        </ul>
      </FoldCard>
      <div className="columns">
        <FoldCard title="Goals" hint={goals.length ? `${goals.length} active` : undefined} aside={<Link to="/fitness/goals">All goals</Link>}>
          {goals.length ? (
            goals.map((goal) => {
              const progress = progressOf(goal, data, today)
              return <Meter key={goal.id} label={goal.title} value={progress.text} percent={progress.percent} />
            })
          ) : (
            <p className="muted">No active goals.</p>
          )}
        </FoldCard>
        <FoldCard title="Latest personal records">
          {records.length ? (
            <ul className="records">
              {records.map(({ exercise, row, value, previous }) => (
                <li key={`${row.workout_id} ${exercise.id}`}>
                  <div>
                    <strong>
                      <Link className="plain-link" to={`/fitness/exercises/${exercise.id}`}>
                        {exercise.name}
                      </Link>
                    </strong>
                    <span>{`${formatBest(exercise.kind, value)}, before ${formatBest(exercise.kind, previous)}`}</span>
                  </div>
                  <time dateTime={row.performed_on}>{formatDate(row.performed_on, { day: 'numeric', month: 'short' })}</time>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">A record appears when you beat an earlier result.</p>
          )}
        </FoldCard>
      </div>
      {data.workouts.length ? (
        <Card title="Recent workouts" aside={<Link to="/fitness/workouts">All workouts</Link>}>
          <WorkoutList workouts={data.workouts.slice(0, 5)} />
        </Card>
      ) : (
        <EmptyState icon={Dumbbell} title="No workouts yet">
          Log your first workout, or make a plan first.
        </EmptyState>
      )}
    </div>
  )
}
