import { Check, Plus, Timer, X } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { ConfirmButton, ModalButton } from '../components/Modal'
import { RemoteView } from '../components/RemoteView'
import { Field, TextArea } from '../components/form'
import { BackLink, Card, EmptyState, Failure } from '../components/ui'
import { formatDate, formatNumber } from '../lib/format'
import { readStorage, writeStorage } from '../lib/storage'
import { useAction } from '../lib/useAction'
import { useNow } from '../lib/useNow'
import { useRemote } from '../lib/useRemote'
import { useToday } from '../lib/useToday'
import type { Exercise, WorkoutInput } from './api'
import { numberIn } from '../lib/numbers'
import { draftFromPlan, draftFromSets, draftKey, elapsedMinutes, emptyDraft, lastTime, newGroup, newSet, parseDraft, storeDraft, toWorkout, type Draft, type DraftGroup, type DraftSet } from './draft'
import { useFitness } from './FitnessLayout'
import { SetInputs, UnitInput } from './fitness-ui'
import { ExerciseForm } from './forms'
import { BEST, clock, count, formatBest } from './shared'

/** Logs a new workout: an empty one, one from a plan, or an earlier one again. An unfinished one comes first. */
export function LogPage() {
  const { api, userId, data } = useFitness()
  const today = useToday()
  const [params] = useSearchParams()
  const planId = params.get('plan')
  const repeatId = params.get('repeat')
  // A new number starts over after the unfinished workout was discarded.
  const [round, setRound] = useState(0)
  const [unfinished] = useState(() => parseDraft(readStorage(draftKey), userId))
  const plan = data.plans.find((item) => item.id === planId)
  // Kept as it was, so refreshing the data does not start the page over.
  const [repeat] = useState(() => data.workouts.find((item) => item.id === repeatId))
  const remote = useRemote(
    useCallback(async () => {
      if (!repeat || (unfinished && !round)) return null
      return draftFromSets({ ...repeat, performed_on: today, minutes: null, notes: '' }, await api.sets({ workout_id: repeat.id }), false)
    }, [api, repeat, today, unfinished, round]),
  )
  const waiting = unfinished && !round
  return (
    <div className="stack">
      <BackLink to="/fitness/workouts">All workouts</BackLink>
      <RemoteView remote={remote}>
        {(repeated) => (
          <WorkoutEditor
            key={round}
            title="Log a workout"
            start={() => (waiting ? unfinished : (repeated ?? (plan ? draftFromPlan(plan, data, today, Date.now()) : emptyDraft(today))))}
            notice={waiting ? 'This is your unfinished workout. Save it, or discard it to start another one.' : undefined}
            keep={(draft) => writeStorage(draftKey, draft ? storeDraft(userId, draft) : '')}
            onDiscard={() => setRound(round + 1)}
          />
        )}
      </RemoteView>
    </div>
  )
}

export function EditWorkoutPage() {
  const { api, data } = useFitness()
  const { workoutId = '' } = useParams()
  const workout = data.workouts.find((item) => item.id === workoutId)
  const remote = useRemote(useCallback(() => api.sets({ workout_id: workoutId }), [api, workoutId]))
  return (
    <div className="stack">
      <BackLink to={workout ? `/fitness/workouts/${workoutId}` : '/fitness/workouts'}>{workout ? 'Back to the workout' : 'All workouts'}</BackLink>
      {workout ? (
        <RemoteView remote={remote}>{(sets) => <WorkoutEditor title="Edit workout" id={workout.id} start={() => draftFromSets(workout, sets, true)} />}</RemoteView>
      ) : (
        <EmptyState icon={Timer} title="Workout not found">
          The workout may have been deleted.
        </EmptyState>
      )}
    </div>
  )
}

interface Rest {
  name: string
  until: number
}
const restFor = (name: string, seconds: number): Rest => ({ name, until: Date.now() + seconds * 1000 })

function WorkoutEditor({ title, id, start, notice, keep, onDiscard }: { title: string; id?: string; start: () => Draft; notice?: string; keep?: (draft: Draft | null) => void; onDiscard?: () => void }) {
  const { api, data, refresh } = useFitness()
  const today = useToday()
  const navigate = useNavigate()
  const [draft, setDraft] = useState(start)
  const [rest, setRest] = useState<Rest>()
  const [problem, setProblem] = useState<string>()
  const { busy, failure, run } = useAction()
  const now = useNow(draft.started_at !== null || rest !== undefined)

  const change = (next: Partial<Draft>) => {
    const changed = { ...draft, ...next }
    setDraft(changed)
    keep?.(changed)
  }
  const changeGroup = (group: DraftGroup, next: Partial<DraftGroup>) => change({ groups: draft.groups.map((item) => (item === group ? { ...group, ...next } : item)) })
  const changeSet = (group: DraftGroup, set: DraftSet, next: Partial<DraftSet>) => changeGroup(group, { sets: group.sets.map((item) => (item === set ? { ...set, ...next } : item)) })
  const markDone = (group: DraftGroup, set: DraftSet, exercise: Exercise) => {
    changeSet(group, set, { done: !set.done })
    const seconds = numberIn(group.rest, { max: 3600, decimals: 0 })
    if (!set.done && !id && seconds) setRest(restFor(exercise.name, seconds))
  }
  const add = (exercise: Exercise) => change({ groups: [...draft.groups, newGroup(exercise, data)] })
  const sets = draft.groups.flatMap((group) => group.sets)
  const open = sets.filter((set) => !set.done).length

  const save = () => {
    const input = toWorkout(draft, data.exercises, Date.now())
    if (typeof input === 'string') return setProblem(input)
    setProblem(undefined)
    void run(async () => {
      const saved = await api.saveWorkout({ ...input, id } as WorkoutInput)
      keep?.(null)
      refresh()
      await navigate(`/fitness/workouts/${saved}`, { replace: true })
    })
  }

  return (
    <>
      <div className="section-head">
        <h2>{title}</h2>
        {keep && (
          <ConfirmButton
            className="button"
            label="Discard"
            title="Discard workout"
            message="Everything entered here will be lost."
            onConfirm={async () => {
              keep(null)
              onDiscard?.()
            }}
          />
        )}
      </div>
      {notice && <p className="notice">{notice}</p>}
      <Card title="Workout">
        <div className="form">
          <div className="field-row">
            <Field label="Name" maxLength={200} value={draft.name} onChange={(event) => change({ name: event.target.value })} />
            <Field label="Date" type="date" value={draft.performed_on} onChange={(event) => change({ performed_on: event.target.value })} />
            {draft.started_at === null && <Field label="Duration in minutes" inputMode="numeric" autoComplete="off" value={draft.minutes} onChange={(event) => change({ minutes: event.target.value })} />}
          </div>
          {!id && (
            <div className="actions">
              {draft.started_at === null ? (
                <button className="button" type="button" onClick={() => change({ started_at: Date.now() - (numberIn(draft.minutes, { max: 1440, decimals: 0 }) ?? 0) * 60_000 })}>
                  <Timer aria-hidden="true" />
                  Start timer
                </button>
              ) : (
                <>
                  <span className="workout-clock" role="timer">
                    {clock(Math.max(0, Math.floor((now - draft.started_at) / 1000)))}
                  </span>
                  <button className="button" type="button" onClick={() => change({ started_at: null, minutes: String(elapsedMinutes(draft.started_at ?? 0, Date.now())) })}>
                    Stop timer
                  </button>
                </>
              )}
            </div>
          )}
          <TextArea label="Notes" maxLength={10000} value={draft.notes} onChange={(event) => change({ notes: event.target.value })} />
        </div>
      </Card>

      {draft.groups.map((group) => {
        const exercise = data.exercises.find((item) => item.id === group.exercise_id)
        const name = exercise?.name ?? 'Deleted exercise'
        const last = exercise && lastTime(exercise, data, id)
        const best = last && BEST[exercise.kind].of(last)
        return (
          <Card
            key={group.id}
            title={name}
            aside={
              <button className="small-button" type="button" aria-label={`Remove ${name}`} onClick={() => change({ groups: draft.groups.filter((item) => item !== group) })}>
                Remove
              </button>
            }
          >
            {last && best !== null && best !== undefined && (
              <p className="muted card-line">{`Last time, ${formatDate(last.performed_on)}: ${count(last.sets, 'set')}, best ${formatBest(exercise.kind, best)}${exercise.kind === 'weight' && last.top_weight_reps ? ` × ${formatNumber(last.top_weight_reps)}` : ''}`}</p>
            )}
            {exercise && (
              <>
                <ol className="set-rows">
                  {group.sets.map((set, index) => (
                    <li key={set.id} className={set.done ? 'set-row done' : 'set-row'}>
                      <span className="set-number" aria-hidden="true">
                        {index + 1}
                      </span>
                      <SetInputs kind={exercise.kind} name={`${name}, set ${index + 1}`} value={set} onChange={(next) => changeSet(group, set, next)} />
                      <button className="check" type="button" aria-pressed={set.done} aria-label={`Done: ${name}, set ${index + 1}`} onClick={() => markDone(group, set, exercise)}>
                        <Check aria-hidden="true" />
                      </button>
                      <button className="icon-button" type="button" aria-label={`Remove set ${index + 1} of ${name}`} onClick={() => changeGroup(group, { sets: group.sets.filter((item) => item !== set) })}>
                        <X aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ol>
                <div className="set-tools">
                  <button className="button" type="button" aria-label={`Add set to ${name}`} onClick={() => changeGroup(group, { sets: [...group.sets, { ...newSet(group.sets.at(-1)), done: Boolean(id) }] })}>
                    <Plus aria-hidden="true" />
                    Add set
                  </button>
                  <span className="rest-field">
                    Rest
                    <UnitInput label={`${name}, rest in seconds`} unit="s" value={group.rest} onChange={(value) => changeGroup(group, { rest: value })} />
                  </span>
                </div>
              </>
            )}
          </Card>
        )
      })}

      <Card title="Add exercise">
        <div className="toolbar">
          <label>
            Exercise
            <select
              value=""
              onChange={(event) => {
                const exercise = data.exercises.find((item) => item.id === event.target.value)
                if (exercise) add(exercise)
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
          <ModalButton label="New exercise" title="New exercise">
            {(close) => (
              <ExerciseForm
                groups={data.exercises.flatMap((item) => item.muscle_group ?? [])}
                onSave={async (input) => {
                  const [added] = await api.addExercises([input])
                  close()
                  refresh()
                  if (added) add({ ...input, id: added.id, archived: false })
                }}
              />
            )}
          </ModalButton>
        </div>
      </Card>

      {open > 0 && (
        <p className="alert">
          <span>{`${count(open, 'set')} not marked as done. Only finished sets are saved.`}</span>
          <button className="small-button" type="button" onClick={() => change({ groups: draft.groups.map((group) => ({ ...group, sets: group.sets.map((set) => ({ ...set, done: true })) })) })}>
            Mark all as done
          </button>
        </p>
      )}
      <Failure>{problem ?? failure}</Failure>
      <div className="actions">
        <button className="button primary" type="button" disabled={busy || (draft.performed_on > today && !id)} onClick={save}>
          {busy ? 'Please wait' : 'Save workout'}
        </button>
        {draft.performed_on > today && !id && <p className="muted">A workout can be saved on its day, not in advance.</p>}
      </div>
      {rest && <RestBar key={rest.until} rest={rest} now={now} onChange={setRest} />}
    </>
  )
}

function RestBar({ rest, now, onChange }: { rest: Rest; now: number; onChange: (rest: Rest | undefined) => void }) {
  const left = Math.max(0, Math.ceil((rest.until - now) / 1000))
  const over = left === 0
  useEffect(() => {
    // Not every device or browser can vibrate.
    if (over && 'vibrate' in navigator) navigator.vibrate(300)
  }, [over])
  return (
    <div className={over ? 'rest-bar over' : 'rest-bar'}>
      <Timer aria-hidden="true" />
      <span className="rest-name">{rest.name}</span>
      <strong role="timer">{over ? 'Rest is over' : `Rest ${clock(left)}`}</strong>
      {!over && (
        <button className="small-button" type="button" onClick={() => onChange({ ...rest, until: rest.until + 30_000 })}>
          Add 30 s
        </button>
      )}
      <button className="small-button" type="button" onClick={() => onChange(undefined)}>
        {over ? 'Close' : 'Skip'}
      </button>
    </div>
  )
}
