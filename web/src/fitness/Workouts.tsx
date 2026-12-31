import { Download, Dumbbell, Plus } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { Filters } from '../components/Phone'
import { Card, EmptyState, Failure } from '../components/ui'
import { downloadFile, toCsv } from '../lib/csv'
import { useAction } from '../lib/useAction'
import { useToday } from '../lib/useToday'
import { useFitness } from './FitnessLayout'
import { WorkoutList } from './fitness-ui'
import { count } from './shared'

const PAGE = 30
const NONE = { search: '', plan: '', exercise: '', from: '', to: '' }

export function Workouts() {
  const { api, data } = useFitness()
  const today = useToday()
  const [filters, setFilters] = useState(NONE)
  const [limit, setLimit] = useState(PAGE)
  const { busy, failure, run } = useAction()
  const names = new Map(data.exercises.map((item) => [item.id, item.name]))
  const used = Map.groupBy(data.history, (row) => row.workout_id)
  const search = filters.search.trim().toLowerCase()
  const found = data.workouts.filter((workout) => {
    const exercises = used.get(workout.id)?.map((row) => row.exercise_id) ?? []
    return (
      [workout.name, workout.notes, ...exercises.map((id) => names.get(id))].join(' ').toLowerCase().includes(search) &&
      (!filters.plan || workout.plan_id === filters.plan) &&
      (!filters.exercise || exercises.includes(filters.exercise)) &&
      (!filters.from || workout.performed_on >= filters.from) &&
      (!filters.to || workout.performed_on <= filters.to)
    )
  })
  const set = (name: keyof typeof NONE) => (event: { target: { value: string } }) => {
    setFilters({ ...filters, [name]: event.target.value })
    setLimit(PAGE)
  }
  const exportCsv = () =>
    run(async () => {
      const sets = Map.groupBy(await api.sets(), (item) => item.workout_id)
      downloadFile(
        `lifeora-workouts-${today}.csv`,
        toCsv([
          ['Date', 'Workout', 'Minutes', 'Exercise', 'Set', 'Weight kg', 'Repetitions', 'Seconds', 'Distance km', 'Rest seconds', 'Notes'],
          ...found.flatMap((workout) => {
            const own = sets.get(workout.id) ?? []
            const about = [workout.performed_on, workout.name, workout.minutes ?? '']
            if (!own.length) return [[...about, '', '', '', '', '', '', '', workout.notes]]
            return own.map((item, index) => [
              ...about,
              names.get(item.exercise_id) ?? '',
              own.slice(0, index + 1).filter((other) => other.exercise_id === item.exercise_id).length,
              item.weight_kg ?? '',
              item.reps ?? '',
              item.seconds ?? '',
              item.distance_m === null ? '' : item.distance_m / 1000,
              item.rest_seconds ?? '',
              workout.notes,
            ])
          }),
        ]),
        'text/csv',
      )
    })
  const filtered = Object.values(filters).some(Boolean)
  return (
    <div className="stack">
      <div className="toolbar">
        <Filters inUse={Object.values(filters)}>
          <label>
            Search
            <input type="search" value={filters.search} onChange={set('search')} placeholder="Name, exercise or notes" />
          </label>
          <label>
            Plan
            <select value={filters.plan} onChange={set('plan')}>
              <option value="">All</option>
              {data.plans.map((plan) => (
                <option key={plan.id} value={plan.id}>
                  {plan.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Exercise
            <select value={filters.exercise} onChange={set('exercise')}>
              <option value="">All</option>
              {data.exercises.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            From
            <input type="date" value={filters.from} onChange={set('from')} />
          </label>
          <label>
            To
            <input type="date" value={filters.to} onChange={set('to')} />
          </label>
          {filtered && (
            <button className="button" type="button" onClick={() => setFilters(NONE)}>
              Clear filters
            </button>
          )}
          <button className="button" type="button" disabled={busy || !found.length} onClick={exportCsv}>
            <Download aria-hidden="true" />
            Export CSV
          </button>
        </Filters>
        <Link className="button primary push" to="/fitness/log">
          <Plus aria-hidden="true" />
          Log a workout
        </Link>
      </div>
      <Failure>{failure}</Failure>
      {found.length ? (
        <Card title={filtered ? 'Matching workouts' : 'All workouts'} aside={<span className="muted">{count(found.length, 'workout')}</span>}>
          <WorkoutList workouts={found.slice(0, limit)} />
          {found.length > limit && (
            <button className="button" type="button" onClick={() => setLimit(limit + PAGE)}>
              Show more
            </button>
          )}
        </Card>
      ) : (
        <EmptyState icon={Dumbbell} title={filtered ? 'No matching workouts' : 'No workouts yet'}>
          {filtered ? 'Change or clear the filters.' : 'Log a workout to start your history.'}
        </EmptyState>
      )}
    </div>
  )
}
