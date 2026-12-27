import { Dumbbell } from 'lucide-react'
import { useCallback, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { LineChart } from '../components/LineChart'
import { ConfirmButton, ModalButton } from '../components/Modal'
import { RemoteView } from '../components/RemoteView'
import { Card, EmptyState, Figures } from '../components/ui'
import { formatDate, formatNumber } from '../lib/format'
import { useAction } from '../lib/useAction'
import { useRemote } from '../lib/useRemote'
import type { Exercise } from './api'
import { useFitness } from './FitnessLayout'
import { BackLink, Failure } from './fitness-ui'
import { ExerciseForm } from './forms'
import { BEST, KINDS, bestOf, formatBest, formatSet, recordsOf } from './shared'

const PAGE = 20

export function ExercisePage() {
  const { data } = useFitness()
  const { exerciseId } = useParams()
  const exercise = data.exercises.find((item) => item.id === exerciseId)
  return (
    <div className="stack">
      <BackLink to="/fitness/exercises">All exercises</BackLink>
      {exercise ? (
        <Details key={exercise.id} exercise={exercise} />
      ) : (
        <EmptyState icon={Dumbbell} title="Exercise not found">
          The exercise may have been deleted.
        </EmptyState>
      )}
    </div>
  )
}

function Details({ exercise }: { exercise: Exercise }) {
  const { api, data, refresh } = useFitness()
  const navigate = useNavigate()
  const [limit, setLimit] = useState(PAGE)
  const { busy, failure, run } = useAction()
  const remote = useRemote(useCallback(() => api.sets({ exercise_id: exercise.id }), [api, exercise.id]))
  const { kind } = exercise
  const rows = data.history.filter((row) => row.exercise_id === exercise.id)
  const best = bestOf(kind, rows)
  const records = new Set(recordsOf({ exercises: [exercise], history: rows }).map((record) => record.row.workout_id))
  const plans = data.plans.filter((plan) => plan.exercises.some((item) => item.exercise_id === exercise.id)).length
  // Two workouts on one day count as one point, the better one.
  const points = [...Map.groupBy(rows, (row) => row.performed_on)].flatMap(([day, own]) => {
    const value = bestOf(kind, own)
    return value === null ? [] : [{ day, value }]
  })
  const goal = data.goals.find((item) => item.status === 'active' && item.exercise_id === exercise.id)
  const heaviest = rows.reduce((most, row) => Math.max(most, Number(row.volume_kg)), 0)
  const figures: [string, string | number][] = [
    ['Workouts', rows.length],
    [BEST[kind].label, best === null ? 'None yet' : formatBest(kind, best)],
    ...(kind === 'weight' ? ([['Most repetitions', Math.max(0, ...rows.map((row) => row.top_reps ?? 0)) || 'None yet'], ['Most lifted in a workout', `${formatNumber(heaviest)} kg`]] satisfies [string, string | number][]) : []),
  ]
  return (
    <>
      <div className="section-head">
        <h2>{exercise.name}</h2>
        <div className="actions">
          <ModalButton label="Edit" title="Edit exercise">
            {(close) => (
              <ExerciseForm
                exercise={exercise}
                used={rows.length > 0 || Boolean(remote.data?.length)}
                groups={data.exercises.flatMap((item) => item.muscle_group ?? [])}
                onSave={async (input) => {
                  await api.updateExercise(exercise.id, input)
                  close()
                  refresh()
                }}
              />
            )}
          </ModalButton>
          <button
            className="button"
            type="button"
            disabled={busy}
            onClick={() =>
              run(async () => {
                await api.updateExercise(exercise.id, { archived: !exercise.archived })
                refresh()
              })
            }
          >
            {exercise.archived ? 'Restore' : 'Archive'}
          </button>
          {remote.data?.length === 0 && (
            <ConfirmButton
              className="button danger"
              label="Delete"
              title="Delete exercise"
              message={`${exercise.name} will be deleted${plans ? ', also from the plans that use it' : ''}, together with its goals. This cannot be undone.`}
              onConfirm={async () => {
                await api.removeExercise(exercise.id)
                await navigate('/fitness/exercises', { replace: true })
                refresh()
              }}
            />
          )}
        </div>
      </div>
      <Failure>{failure}</Failure>
      <Card title="Personal records" aside={exercise.archived && <span className="tag">Archived</span>}>
        <Figures figures={figures} />
        <p className="muted spaced">{[exercise.muscle_group, KINDS[kind]].filter(Boolean).join(' · ')}</p>
        {exercise.notes && <p className="note spaced">{exercise.notes}</p>}
      </Card>
      {points.length > 0 && (
        <Card title={`${BEST[kind].label} over time`}>
          <LineChart points={points} unit={BEST[kind].unit} target={goal?.target} />
        </Card>
      )}
      <RemoteView remote={remote}>
        {(sets) => {
          const byWorkout = Map.groupBy(sets, (item) => item.workout_id)
          const workouts = data.workouts.filter((workout) => byWorkout.has(workout.id))
          return workouts.length ? (
            <Card title="History">
              <ul className="records">
                {workouts.slice(0, limit).map((workout) => (
                  <li key={workout.id}>
                    <div>
                      <strong>
                        <Link className="plain-link" to={`/fitness/workouts/${workout.id}`}>
                          {formatDate(workout.performed_on)}
                        </Link>
                      </strong>
                      <span>{(byWorkout.get(workout.id) ?? []).map(formatSet).join(' / ')}</span>
                    </div>
                    {records.has(workout.id) && <span className="tag record">Record</span>}
                  </li>
                ))}
              </ul>
              {workouts.length > limit && (
                <button className="button" type="button" onClick={() => setLimit(limit + PAGE)}>
                  Show more
                </button>
              )}
            </Card>
          ) : (
            <p className="muted">Not done yet. Sets you log appear here.</p>
          )
        }}
      </RemoteView>
    </>
  )
}
