import type { Exercise, Kind, Plan, PlanItem, SetNumbers, WorkoutInput, WorkoutSet } from './api'
import { BEST, type FitnessData } from './shared'

/** What is typed for a set, kept as text until it is saved. */
export interface SetText {
  weight: string
  reps: string
  seconds: string
  km: string
  minutes: string
}
export type SetKey = keyof SetText
export const FIELDS: Record<SetKey, { unit: string; label: string; error: string; max: number; decimals: number; zero?: boolean }> = {
  weight: { unit: 'kg', label: 'weight in kg', error: 'a weight up to 9,999 kg', max: 9999, decimals: 2, zero: true },
  reps: { unit: 'reps', label: 'repetitions', error: 'the repetitions, up to 1,000', max: 1000, decimals: 0, zero: true },
  seconds: { unit: 's', label: 'seconds', error: 'the seconds', max: 86400, decimals: 0 },
  km: { unit: 'km', label: 'distance in km', error: 'a distance up to 9,999 km', max: 9999, decimals: 3 },
  minutes: { unit: 'min', label: 'minutes', error: 'the minutes', max: 1440, decimals: 1 },
}
export const KEYS: Record<Kind, SetKey[]> = { weight: ['weight', 'reps'], reps: ['reps'], time: ['seconds'], distance: ['km', 'minutes'] }
const EMPTY: SetText = { weight: '', reps: '', seconds: '', km: '', minutes: '' }

/** null for an empty field, undefined when it cannot be used. */
export function numberIn(text: string, { max, decimals, zero = false }: { max: number; decimals: number; zero?: boolean }): number | null | undefined {
  const typed = text.trim().replace(',', '.')
  if (!typed) return null
  const value = Number(typed)
  if (!/^\d+(\.\d+)?$/.test(typed) || (typed.split('.')[1]?.length ?? 0) > decimals || value > max || (!zero && value === 0)) return undefined
  return value
}

export const toText = (set: SetNumbers): SetText => {
  const text = (value: number | null) => (value === null ? '' : String(value))
  return { weight: text(set.weight_kg), reps: text(set.reps), seconds: text(set.seconds), km: text(set.distance_m && set.distance_m / 1000), minutes: text(set.seconds && Math.round(set.seconds / 6) / 10) }
}

/** The numbers to save, or what is wrong in words that follow "Enter". A target may be empty; a finished set may not. */
export function toNumbers(kind: Kind, text: SetText, target = false): SetNumbers | string {
  const read = Object.fromEntries(KEYS[kind].map((key) => [key, numberIn(text[key], FIELDS[key])])) as Partial<Record<SetKey, number | null>>
  for (const key of KEYS[kind]) if (read[key] === undefined) return FIELDS[key].error
  if (target && read.reps === 0) return FIELDS.reps.error
  if (!target) {
    if ((kind === 'weight' || kind === 'reps') && read.reps === null) return FIELDS.reps.error
    if (kind === 'time' && read.seconds === null) return FIELDS.seconds.error
    if (kind === 'distance' && read.km === null && read.minutes === null) return 'a distance or the minutes'
  }
  const { weight = null, reps = null, seconds = null, km = null, minutes = null } = read
  return { weight_kg: weight, reps, seconds: kind === 'distance' ? minutes && Math.round(minutes * 60) : seconds, distance_m: km && Math.round(km * 1000) }
}

export interface DraftSet extends SetText {
  id: string
  done: boolean
}
export interface DraftGroup {
  id: string
  exercise_id: string
  rest: string
  sets: DraftSet[]
}
export interface Draft {
  plan_id: string | null
  name: string
  performed_on: string
  minutes: string
  notes: string
  /** Set while the workout is being timed. */
  started_at: number | null
  groups: DraftGroup[]
}

const id = () => crypto.randomUUID()
export const newSet = (from: SetText = EMPTY): DraftSet => ({ ...from, id: id(), done: false })
export const emptyDraft = (today: string): Draft => ({ plan_id: null, name: '', performed_on: today, minutes: '', notes: '', started_at: null, groups: [] })

/** What was done the last time, to compare with. */
export const lastTime = (exercise: Exercise, { history }: Pick<FitnessData, 'history'>, except?: string) => history.findLast((row) => row.exercise_id === exercise.id && row.workout_id !== except && BEST[exercise.kind].of(row) !== null)

export function newGroup(exercise: Exercise, data: Pick<FitnessData, 'history'>, item?: PlanItem): DraftGroup {
  const text = item ? toText(item) : EMPTY
  // Without a planned weight, the last one is a better start than an empty field.
  if (exercise.kind === 'weight' && !text.weight) text.weight = String(lastTime(exercise, data)?.top_weight_kg ?? '')
  return { id: id(), exercise_id: exercise.id, rest: String(item?.rest_seconds ?? ''), sets: Array.from({ length: item?.sets ?? 1 }, () => newSet(text)) }
}

export function draftFromPlan(plan: Plan, data: FitnessData, today: string, now: number): Draft {
  return {
    ...emptyDraft(today),
    plan_id: plan.id,
    name: plan.name,
    started_at: now,
    groups: plan.exercises.flatMap((item) => {
      const exercise = data.exercises.find((own) => own.id === item.exercise_id)
      return exercise ? [newGroup(exercise, data, item)] : []
    }),
  }
}

type DoneSet = Omit<WorkoutSet, 'workout_id'>
/** Sets that follow each other with the same exercise belong together. */
export function groupSets(sets: DoneSet[]) {
  const groups: { exercise_id: string; rest_seconds: number | null; sets: DoneSet[] }[] = []
  for (const set of sets) {
    let group = groups.at(-1)
    if (group?.exercise_id !== set.exercise_id) groups.push((group = { exercise_id: set.exercise_id, rest_seconds: set.rest_seconds, sets: [] }))
    group.sets.push(set)
  }
  return groups
}

/** For editing a saved workout, or for doing the same one again. */
export function draftFromSets(workout: Omit<WorkoutInput, 'sets'>, sets: DoneSet[], done: boolean): Draft {
  const groups = groupSets(sets).map((group): DraftGroup => ({ id: id(), exercise_id: group.exercise_id, rest: String(group.rest_seconds ?? ''), sets: group.sets.map((set) => ({ ...toText(set), id: id(), done })) }))
  return { plan_id: workout.plan_id, name: workout.name, performed_on: workout.performed_on, minutes: String(workout.minutes ?? ''), notes: workout.notes, started_at: null, groups }
}

export const elapsedMinutes = (started: number, now: number) => Math.min(1440, Math.max(1, Math.round((now - started) / 60_000)))

/** The workout to save, with only the sets that were done, or a message about what to correct. */
export function toWorkout(draft: Draft, exercises: Exercise[], now: number): Omit<WorkoutInput, 'id'> | string {
  if (!draft.name.trim()) return 'Enter a name for the workout.'
  if (!draft.performed_on) return 'Enter the date.'
  const minutes = draft.started_at !== null ? elapsedMinutes(draft.started_at, now) : numberIn(draft.minutes, { max: 1440, decimals: 0 })
  if (minutes === undefined) return 'Enter the duration in whole minutes, up to 1,440.'
  const sets: WorkoutInput['sets'] = []
  for (const group of draft.groups) {
    const exercise = exercises.find((item) => item.id === group.exercise_id)
    if (!exercise) return 'An exercise in this workout was deleted. Remove it and try again.'
    const rest = numberIn(group.rest, { max: 3600, decimals: 0, zero: true })
    if (rest === undefined) return `${exercise.name}: enter the rest in seconds, up to 3,600.`
    for (const [index, set] of group.sets.entries()) {
      if (!set.done) continue
      const numbers = toNumbers(exercise.kind, set)
      if (typeof numbers === 'string') return `${exercise.name}, set ${index + 1}: enter ${numbers}.`
      sets.push({ exercise_id: exercise.id, ...numbers, rest_seconds: rest })
    }
  }
  if (!sets.length && minutes === null) return 'Mark at least one set as done, or enter the duration.'
  return { plan_id: draft.plan_id, name: draft.name.trim(), performed_on: draft.performed_on, minutes, notes: draft.notes.trim(), sets }
}

const KEY = 'syntra-workout-draft'
/** An unfinished workout stays in this browser, so locking the phone or reloading does not lose it. */
export function parseDraft(stored: string | null, userId: string): Draft | null {
  try {
    const { user, draft } = JSON.parse(stored ?? '') as { user: string; draft: Draft }
    return user === userId && Array.isArray(draft.groups) ? draft : null
  } catch {
    return null
  }
}
export const draftKey = KEY
export const storeDraft = (userId: string, draft: Draft) => JSON.stringify({ user: userId, draft })
