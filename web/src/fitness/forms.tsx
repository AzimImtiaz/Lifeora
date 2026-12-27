import { useId, useState } from 'react'
import { Field, Form, Select, TextArea } from '../components/form'
import { formatNumber } from '../lib/format'
import { attempt } from '../lib/useRemote'
import { BODY_FIELDS, BODY_KEYS, type Exercise, type ExerciseInput, type Goal, type GoalInput, type GoalStatus, type Kind, type Measurement, type MeasurementInput, type Metric, type Photo, type PhotoInput, type Pose } from './api'
import { numberIn } from '../lib/numbers'
import { BEST, GOAL_STATUSES, KINDS, MUSCLE_GROUPS, POSES, bestOf, count, formatBest, latestOf, type FitnessData } from './shared'

const options = (labels: Record<string, string>) =>
  Object.entries(labels).map(([value, label]) => (
    <option key={value} value={value}>
      {label}
    </option>
  ))

export function ExerciseForm({ exercise, groups, used = false, onSave }: { exercise?: Exercise; groups: string[]; used?: boolean; onSave: (input: ExerciseInput) => Promise<void> }) {
  const list = useId()
  return (
    <Form
      submitLabel="Save exercise"
      validate={(v) => ({ name: v.name?.trim() ? undefined : 'Enter a name.' })}
      onSubmit={(v) => attempt(() => onSave({ name: v.name?.trim() ?? '', muscle_group: v.muscle_group?.trim() || null, kind: (v.kind as Kind | undefined) ?? exercise?.kind ?? 'weight', notes: v.notes?.trim() ?? '' }))}
    >
      {(errors) => (
        <>
          <Field label="Name" name="name" maxLength={200} defaultValue={exercise?.name} error={errors.name} />
          <Field label="Muscle group" name="muscle_group" maxLength={200} list={list} defaultValue={exercise?.muscle_group ?? ''} />
          <datalist id={list}>
            {[...new Set([...MUSCLE_GROUPS, ...groups])].map((group) => (
              <option key={group} value={group} />
            ))}
          </datalist>
          <Select label="What you record" name="kind" defaultValue={exercise?.kind ?? 'weight'} disabled={used}>
            {options(KINDS)}
          </Select>
          {used && <p className="muted">This cannot change once sets are recorded.</p>}
          <TextArea label="Notes" name="notes" maxLength={10000} defaultValue={exercise?.notes} />
        </>
      )}
    </Form>
  )
}

export function MeasurementForm({ measurement, today, onSave }: { measurement?: Measurement; today: string; onSave: (input: MeasurementInput) => Promise<void> }) {
  const read = (v: Record<string, string>, key: (typeof BODY_KEYS)[number]) => {
    const { max, min = key === 'body_fat_percent' ? 0 : 1 } = BODY_FIELDS[key] as { max: number; min?: number }
    const value = numberIn(v[key] ?? '', { max, decimals: key === 'weight_kg' ? 2 : 1, zero: key === 'body_fat_percent' })
    return value !== null && value !== undefined && value < min ? undefined : value
  }
  return (
    <Form
      submitLabel="Save measurements"
      validate={(v) => ({
        measured_on: v.measured_on ? (v.measured_on > today ? 'The date must not be in the future.' : undefined) : 'Enter the date.',
        weight_kg: BODY_KEYS.every((key) => read(v, key) === null) ? 'Enter at least one measurement.' : undefined,
        ...Object.fromEntries(BODY_KEYS.filter((key) => read(v, key) === undefined).map((key) => [key, `Enter a number up to ${BODY_FIELDS[key].max}, with at most ${key === 'weight_kg' ? 2 : 1} decimal${key === 'weight_kg' ? 's' : ''}.`])),
      })}
      onSubmit={(v) => attempt(() => onSave({ measured_on: v.measured_on ?? '', notes: v.notes?.trim() ?? '', ...(Object.fromEntries(BODY_KEYS.map((key) => [key, read(v, key) ?? null])) as Record<(typeof BODY_KEYS)[number], number | null>) }))}
    >
      {(errors) => (
        <>
          <Field label="Date" name="measured_on" type="date" max={today} defaultValue={measurement?.measured_on ?? today} error={errors.measured_on} />
          <div className="field-row">
            {BODY_KEYS.map((key) => (
              <Field key={key} label={`${BODY_FIELDS[key].label} (${BODY_FIELDS[key].unit})`} name={key} inputMode="decimal" autoComplete="off" defaultValue={measurement?.[key] ?? ''} error={errors[key]} />
            ))}
          </div>
          <TextArea label="Notes" name="notes" maxLength={10000} defaultValue={measurement?.notes} />
        </>
      )}
    </Form>
  )
}

export function PhotoForm({ photo, today, onSave }: { photo?: Photo; today: string; onSave: (input: PhotoInput, file: File | undefined) => Promise<void> }) {
  const [file, setFile] = useState<File>()
  return (
    <Form
      submitLabel="Save photo"
      validate={(v) => ({ file: photo || file ? undefined : 'Choose a photo.', taken_on: !v.taken_on ? 'Enter the date.' : v.taken_on > today ? 'The date must not be in the future.' : undefined })}
      onSubmit={(v) => attempt(() => onSave({ taken_on: v.taken_on ?? '', pose: v.pose as Pose, notes: v.notes?.trim() ?? '' }, file))}
    >
      {(errors) => (
        <>
          {!photo && <Field label="Photo" name="file" type="file" accept="image/*" hint="Only you can see it. Location details are removed." error={errors.file} onChange={(event) => setFile(event.target.files?.[0])} />}
          <div className="field-row">
            <Field label="Date" name="taken_on" type="date" max={today} defaultValue={photo?.taken_on ?? today} error={errors.taken_on} />
            <Select label="View" name="pose" defaultValue={photo?.pose ?? 'front'}>
              {options(POSES)}
            </Select>
          </div>
          <TextArea label="Notes" name="notes" maxLength={10000} defaultValue={photo?.notes} />
        </>
      )}
    </Form>
  )
}

export const METRICS: Record<Metric, string> = { body_weight: 'Reach a body weight', exercise_best: 'Improve an exercise', weekly_workouts: 'Train regularly' }

export function GoalForm({ goal, data, today, onSave }: { goal?: Goal; data: FitnessData; today: string; onSave: (input: GoalInput) => Promise<void> }) {
  const [metric, setMetric] = useState<Metric>(goal?.metric ?? 'body_weight')
  const choices = data.exercises.filter((item) => !item.archived || item.id === goal?.exercise_id)
  const [chosen, setChosen] = useState(goal?.exercise_id ?? choices[0]?.id ?? '')
  const exercise = data.exercises.find((item) => item.id === chosen)
  const kind = exercise?.kind ?? 'weight'
  const unit = metric === 'body_weight' ? 'kg' : metric === 'exercise_best' ? BEST[kind].unit : 'workouts a week'
  const target = (text = '') => numberIn(text, metric === 'weekly_workouts' ? { max: 21, decimals: 0 } : { max: metric === 'body_weight' ? 999 : 86400, decimals: 2 }) ?? undefined
  const name = (value: number) => (metric === 'body_weight' ? `Reach ${formatNumber(value)} kg` : metric === 'exercise_best' ? `${exercise?.name}: ${formatBest(kind, value)}` : `${count(value, 'workout')} a week`)
  const startOf = () => (metric === 'body_weight' ? latestOf(data.measurements, 'weight_kg')?.value : metric === 'exercise_best' ? bestOf(kind, data.history.filter((row) => row.exercise_id === chosen)) : null) ?? null
  return (
    <Form
      submitLabel="Save goal"
      validate={(v) => ({
        exercise_id: metric === 'exercise_best' && !exercise ? 'Add an exercise to your library first.' : undefined,
        target: target(v.target) === undefined ? (metric === 'weekly_workouts' ? 'Enter a whole number from 1 to 21.' : 'Enter a number above 0, with at most 2 decimals.') : undefined,
        starts_on: v.starts_on ? undefined : 'Enter the start date.',
        ends_on: v.ends_on && v.starts_on && v.ends_on < v.starts_on ? 'The target date must not be before the start date.' : undefined,
      })}
      onSubmit={(v) =>
        attempt(() => {
          const value = target(v.target) ?? 0
          return onSave({
            title: v.title?.trim() || name(value),
            metric,
            exercise_id: metric === 'exercise_best' ? chosen : null,
            target: value,
            // The starting point stays the same when a goal is edited.
            start_value: goal && goal.exercise_id === (metric === 'exercise_best' ? chosen : null) ? goal.start_value : startOf(),
            starts_on: v.starts_on ?? today,
            ends_on: v.ends_on || null,
            status: (v.status as GoalStatus | undefined) ?? 'active',
          })
        })
      }
    >
      {(errors) => (
        <>
          <Select label="Goal" name="metric" value={metric} disabled={Boolean(goal)} onChange={(event) => setMetric(event.target.value as Metric)}>
            {options(METRICS)}
          </Select>
          {metric === 'exercise_best' && (
            <>
              <Select label="Exercise" name="exercise_id" value={chosen} onChange={(event) => setChosen(event.target.value)}>
                {choices.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </Select>
              {errors.exercise_id && <p className="error">{errors.exercise_id}</p>}
            </>
          )}
          <Field label={`Target (${unit})`} name="target" inputMode="decimal" autoComplete="off" defaultValue={goal?.target ?? ''} error={errors.target} />
          <Field label="Title" name="title" maxLength={200} defaultValue={goal?.title ?? ''} hint="Leave empty to name it after the target." />
          <div className="field-row">
            <Field label="Start date" name="starts_on" type="date" defaultValue={goal?.starts_on ?? today} error={errors.starts_on} />
            <Field label="Target date" name="ends_on" type="date" defaultValue={goal?.ends_on ?? ''} error={errors.ends_on} />
          </div>
          {goal && (
            <Select label="Status" name="status" defaultValue={goal.status}>
              {options(GOAL_STATUSES)}
            </Select>
          )}
        </>
      )}
    </Form>
  )
}
