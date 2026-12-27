import type { ReactNode } from 'react'
import { ArrowLeft } from 'lucide-react'
import { Link } from 'react-router'
import { formatDate } from '../lib/format'
import type { Kind, Workout } from './api'
import { FIELDS, KEYS, type SetKey, type SetText } from './draft'
import { useFitness } from './FitnessLayout'
import { workoutSummary } from './shared'

export function Failure({ children }: { children?: string }) {
  return children ? (
    <p className="error" role="alert">
      {children}
    </p>
  ) : null
}

export function BackLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="back-link">
      <ArrowLeft aria-hidden="true" />
      {children}
    </Link>
  )
}

/** A small number field with its unit beside it. */
export function UnitInput({ label, unit, value, onChange }: { label: string; unit: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="unit-input">
      <input inputMode="decimal" autoComplete="off" maxLength={8} aria-label={label} value={value} onChange={(event) => onChange(event.target.value)} />
      <span aria-hidden="true">{unit}</span>
    </label>
  )
}

export function SetInputs({ kind, name, value, onChange }: { kind: Kind; name: string; value: SetText; onChange: (change: Partial<Record<SetKey, string>>) => void }) {
  return KEYS[kind].map((key) => <UnitInput key={key} label={`${name}, ${FIELDS[key].label}`} unit={FIELDS[key].unit} value={value[key]} onChange={(text) => onChange({ [key]: text })} />)
}

export function WorkoutList({ workouts, children }: { workouts: Workout[]; children?: (workout: Workout) => ReactNode }) {
  const { data } = useFitness()
  return (
    <ul className="records">
      {workouts.map((workout) => (
        <li key={workout.id}>
          <div>
            <strong>
              <Link className="plain-link" to={`/fitness/workouts/${workout.id}`}>
                {workout.name}
              </Link>
            </strong>
            <span>{workoutSummary(workout, data.history) || 'No sets recorded'}</span>
          </div>
          <time dateTime={workout.performed_on}>{formatDate(workout.performed_on)}</time>
          {children?.(workout)}
        </li>
      ))}
    </ul>
  )
}
