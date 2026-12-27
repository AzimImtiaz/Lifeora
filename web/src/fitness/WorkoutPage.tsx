import { Dumbbell } from 'lucide-react'
import { useCallback } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ConfirmButton } from '../components/Modal'
import { RemoteView } from '../components/RemoteView'
import { Card, EmptyState } from '../components/ui'
import { formatDate, formatMinutes } from '../lib/format'
import { useRemote } from '../lib/useRemote'
import type { Workout } from './api'
import { groupSets } from './draft'
import { useFitness } from './FitnessLayout'
import { BackLink } from './fitness-ui'
import { formatBest, formatSet, recordsOf } from './shared'

export function WorkoutPage() {
  const { data, pending } = useFitness()
  const { workoutId } = useParams()
  const workout = data.workouts.find((item) => item.id === workoutId)
  return (
    <div className="stack">
      <BackLink to="/fitness/workouts">All workouts</BackLink>
      {workout ? (
        <Details key={workout.id} workout={workout} />
      ) : pending ? (
        <p role="status">Loading</p>
      ) : (
        <EmptyState icon={Dumbbell} title="Workout not found">
          The workout may have been deleted.
        </EmptyState>
      )}
    </div>
  )
}

function Details({ workout }: { workout: Workout }) {
  const { api, data, refresh } = useFitness()
  const navigate = useNavigate()
  const remote = useRemote(useCallback(() => api.sets({ workout_id: workout.id }), [api, workout.id]))
  const records = recordsOf(data).filter((record) => record.row.workout_id === workout.id)
  const plan = data.plans.find((item) => item.id === workout.plan_id)
  return (
    <>
      <div className="section-head">
        <h2>{workout.name}</h2>
        <div className="actions">
          <Link className="button" to={`/fitness/log?repeat=${workout.id}`}>
            Do it again
          </Link>
          <Link className="button" to={`/fitness/workouts/${workout.id}/edit`}>
            Edit
          </Link>
          <ConfirmButton
            className="button danger"
            label="Delete"
            title="Delete workout"
            message={`${workout.name} on ${formatDate(workout.performed_on)} and its sets will be deleted. This cannot be undone.`}
            onConfirm={async () => {
              await api.removeWorkout(workout.id)
              await navigate('/fitness/workouts', { replace: true })
              refresh()
            }}
          />
        </div>
      </div>
      <Card title="Details">
        <dl className="summary details">
          <div>
            <dt>Date</dt>
            <dd>{formatDate(workout.performed_on, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</dd>
          </div>
          <div>
            <dt>Duration</dt>
            <dd>{workout.minutes ? formatMinutes(workout.minutes) : 'Not recorded'}</dd>
          </div>
          {plan && (
            <div>
              <dt>Plan</dt>
              <dd>
                <Link to={`/fitness/plans/${plan.id}`}>{plan.name}</Link>
              </dd>
            </div>
          )}
        </dl>
        {workout.notes && <p className="note spaced">{workout.notes}</p>}
      </Card>
      <RemoteView remote={remote}>
        {(sets) =>
          sets.length ? (
            groupSets(sets).map(({ exercise_id, rest_seconds, sets: own }, position) => {
              const exercise = data.exercises.find((item) => item.id === exercise_id)
              const record = records.find((item) => item.exercise.id === exercise_id)
              return (
                <Card key={position} title={exercise?.name ?? 'Exercise'} aside={<Link to={`/fitness/exercises/${exercise_id}`} aria-label={`History of ${exercise?.name}`}>History</Link>}>
                  {record && <p className="tag record card-line">{`Personal record: ${formatBest(record.exercise.kind, record.value)}`}</p>}
                  <ol className="set-list">
                    {own.map((item, index) => (
                      <li key={index}>{formatSet(item)}</li>
                    ))}
                  </ol>
                  {rest_seconds !== null && <p className="muted">{`Rest between sets: ${rest_seconds} s`}</p>}
                </Card>
              )
            })
          ) : (
            <p className="muted">No sets were recorded.</p>
          )
        }
      </RemoteView>
    </>
  )
}
