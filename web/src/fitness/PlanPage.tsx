import { ArrowDown, ArrowUp, ClipboardList, X } from 'lucide-react'
import { useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { Field, TextArea } from '../components/form'
import { BackLink, Card, EmptyState, Failure } from '../components/ui'
import { useAction } from '../lib/useAction'
import type { ExerciseInput, Kind, Plan, PlanItem } from './api'
import { numberIn } from '../lib/numbers'
import { toNumbers, toText, type SetText } from './draft'
import { useFitness } from './FitnessLayout'
import { SetInputs, UnitInput } from './fitness-ui'
import { COMMON_EXERCISES, TEMPLATES, WEEKDAYS } from './shared'

interface Row extends SetText {
  key: string
  /** Empty for an exercise that is added to the library when the plan is saved. */
  exercise_id: string
  name: string
  kind: Kind
  sets: string
  rest: string
}

export function PlanPage() {
  const { data } = useFitness()
  const { planId } = useParams()
  const [params] = useSearchParams()
  const from = params.get('from') ?? ''
  const plan = data.plans.find((item) => item.id === planId)
  return (
    <div className="stack">
      <BackLink to="/fitness/plans">All plans</BackLink>
      {planId && !plan ? (
        <EmptyState icon={ClipboardList} title="Plan not found">
          The plan may have been deleted.
        </EmptyState>
      ) : (
        <PlanEditor key={planId ?? from} plan={plan} template={Object.hasOwn(TEMPLATES, from) ? TEMPLATES[from] : undefined} />
      )}
    </div>
  )
}

const rowOf = (exercise: { id?: string; name: string; kind: Kind }, item?: PlanItem): Row => ({
  ...toText(item ?? { reps: null, weight_kg: null, seconds: null, distance_m: null }),
  key: crypto.randomUUID(),
  exercise_id: exercise.id ?? '',
  name: exercise.name,
  kind: exercise.kind,
  sets: String(item?.sets ?? ''),
  rest: String(item?.rest_seconds ?? ''),
})

function PlanEditor({ plan, template }: { plan?: Plan; template?: { name: string; exercises: string[] } }) {
  const { api, data, refresh } = useFitness()
  const navigate = useNavigate()
  const [name, setName] = useState(plan?.name ?? template?.name ?? '')
  const [notes, setNotes] = useState(plan?.notes ?? '')
  const [weekdays, setWeekdays] = useState(plan?.weekdays ?? [])
  const [rows, setRows] = useState((): Row[] => {
    if (plan) {
      return plan.exercises.flatMap((item) => {
        const exercise = data.exercises.find((own) => own.id === item.exercise_id)
        return exercise ? [rowOf(exercise, item)] : []
      })
    }
    return (template?.exercises ?? []).flatMap((wanted) => {
      const exercise = data.exercises.find((own) => own.name.toLowerCase() === wanted.toLowerCase()) ?? COMMON_EXERCISES.find((item) => item.name === wanted)
      return exercise ? [rowOf(exercise)] : []
    })
  })
  const [problem, setProblem] = useState<string>()
  const { busy, failure, run } = useAction()
  const change = (row: Row, next: Partial<Row>) => setRows(rows.map((item) => (item === row ? { ...row, ...next } : item)))
  const move = (index: number, by: number) => {
    const next = [...rows]
    const [row] = next.splice(index, 1)
    if (row) next.splice(index + by, 0, row)
    setRows(next)
  }

  const save = () => {
    if (!name.trim()) return setProblem('Enter a name for the plan.')
    const items: PlanItem[] = []
    for (const row of rows) {
      const sets = numberIn(row.sets, { max: 100, decimals: 0 })
      const rest = numberIn(row.rest, { max: 3600, decimals: 0, zero: true })
      const numbers = toNumbers(row.kind, row, true)
      if (sets === undefined) return setProblem(`${row.name}: enter the number of sets, up to 100.`)
      if (rest === undefined) return setProblem(`${row.name}: enter the rest in seconds, up to 3,600.`)
      if (typeof numbers === 'string') return setProblem(`${row.name}: enter ${numbers}.`)
      items.push({ exercise_id: row.exercise_id, sets, rest_seconds: rest, ...numbers })
    }
    setProblem(undefined)
    void run(async () => {
      const missing = rows.filter((row) => !row.exercise_id).flatMap((row): ExerciseInput[] => COMMON_EXERCISES.filter((item) => item.name === row.name))
      const added = new Map((missing.length ? await api.addExercises(missing) : []).map((item) => [item.name, item.id]))
      const ids = rows.map((row) => row.exercise_id || (added.get(row.name) ?? ''))
      // Kept, so saving again after a failure does not add the same exercises twice.
      setRows(rows.map((row, index) => ({ ...row, exercise_id: ids[index] ?? '' })))
      await api.savePlan({ id: plan?.id, name: name.trim(), notes: notes.trim(), weekdays, exercises: items.map((item, index) => ({ ...item, exercise_id: ids[index] ?? '' })) })
      refresh()
      await navigate('/fitness/plans')
    })
  }

  return (
    <>
      <div className="section-head">
        <h2>{plan ? 'Edit plan' : 'New plan'}</h2>
      </div>
      <Card title="Plan">
        <div className="form">
          <Field label="Name" maxLength={200} value={name} onChange={(event) => setName(event.target.value)} />
          <fieldset className="weekdays">
            <legend>Training days</legend>
            {[...WEEKDAYS.keys()].map((offset) => {
              const day = (offset + data.weekStartsOn) % 7
              return (
                <button key={day} type="button" aria-pressed={weekdays.includes(day)} aria-label={WEEKDAYS[day]} onClick={() => setWeekdays(weekdays.includes(day) ? weekdays.filter((item) => item !== day) : [...weekdays, day])}>
                  {WEEKDAYS[day]?.slice(0, 3)}
                </button>
              )
            })}
          </fieldset>
          <TextArea label="Notes" maxLength={10000} value={notes} onChange={(event) => setNotes(event.target.value)} />
        </div>
      </Card>
      <Card title="Exercises">
        <p className="muted card-line">Targets are optional. Empty ones can be filled in while you train.</p>
        <ol className="plan-rows">
          {rows.map((row, index) => (
            <li key={row.key}>
              <div className="plan-row-head">
                <strong>{row.name}</strong>
                <button className="icon-button" type="button" disabled={index === 0} aria-label={`Move ${row.name} up`} onClick={() => move(index, -1)}>
                  <ArrowUp aria-hidden="true" />
                </button>
                <button className="icon-button" type="button" disabled={index === rows.length - 1} aria-label={`Move ${row.name} down`} onClick={() => move(index, 1)}>
                  <ArrowDown aria-hidden="true" />
                </button>
                <button className="icon-button" type="button" aria-label={`Remove ${row.name}`} onClick={() => setRows(rows.filter((item) => item !== row))}>
                  <X aria-hidden="true" />
                </button>
              </div>
              <div className="plan-targets">
                <UnitInput label={`${row.name}, sets`} unit="sets" value={row.sets} onChange={(sets) => change(row, { sets })} />
                <SetInputs kind={row.kind} name={row.name} value={row} onChange={(next) => change(row, next)} />
                <UnitInput label={`${row.name}, rest in seconds`} unit="s rest" value={row.rest} onChange={(rest) => change(row, { rest })} />
              </div>
            </li>
          ))}
        </ol>
        <div className="toolbar spaced">
          <label>
            Add exercise
            <select
              value=""
              onChange={(event) => {
                const exercise = data.exercises.find((item) => item.id === event.target.value)
                if (exercise) setRows([...rows, rowOf(exercise)])
              }}
            >
              <option value="">Choose from your library</option>
              {data.exercises
                .filter((item) => !item.archived)
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
            </select>
          </label>
        </div>
      </Card>
      <Failure>{problem ?? failure}</Failure>
      <div className="actions">
        <button className="button primary" type="button" disabled={busy} onClick={save}>
          {busy ? 'Please wait' : 'Save plan'}
        </button>
      </div>
    </>
  )
}
