import { formatMinutes, formatNumber } from '../lib/format'
import { rangeOf } from '../lib/period'
import type { Exercise, ExerciseInput, Goal, GoalStatus, HistoryRow, Kind, Measurement, Plan, Pose, SetNumbers, Workout } from './api'

export interface FitnessData {
  exercises: Exercise[]
  plans: Plan[]
  /** Latest first. */
  workouts: Workout[]
  /** Oldest first. */
  history: HistoryRow[]
  /** Oldest first. */
  measurements: Measurement[]
  goals: Goal[]
  weekStartsOn: number
}

export const KINDS: Record<Kind, string> = { weight: 'Weight and repetitions', reps: 'Repetitions', time: 'Time', distance: 'Distance and time' }
export const POSES: Record<Pose, string> = { front: 'Front', side: 'Side', back: 'Back', other: 'Other' }
export const GOAL_STATUSES: Record<GoalStatus, string> = { active: 'Active', achieved: 'Achieved', archived: 'Archived' }
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export const MUSCLE_GROUPS = ['Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Legs', 'Glutes', 'Core', 'Cardio', 'Full body']

const exercise = (name: string, muscle_group: string, kind: Kind = 'weight'): ExerciseInput => ({ name, muscle_group, kind, notes: '' })
/** Names only, added when the user asks. All targets and results come from the user. */
export const COMMON_EXERCISES = [
  exercise('Bench press', 'Chest'), exercise('Incline dumbbell press', 'Chest'), exercise('Push-up', 'Chest', 'reps'),
  exercise('Overhead press', 'Shoulders'), exercise('Lateral raise', 'Shoulders'), exercise('Triceps pushdown', 'Triceps'),
  exercise('Pull-up', 'Back', 'reps'), exercise('Barbell row', 'Back'), exercise('Lat pulldown', 'Back'), exercise('Face pull', 'Shoulders'), exercise('Biceps curl', 'Biceps'),
  exercise('Squat', 'Legs'), exercise('Romanian deadlift', 'Legs'), exercise('Leg press', 'Legs'), exercise('Leg curl', 'Legs'), exercise('Calf raise', 'Legs'),
  exercise('Deadlift', 'Back'), exercise('Plank', 'Core', 'time'), exercise('Running', 'Cardio', 'distance'), exercise('Cycling', 'Cardio', 'distance'),
]
export const TEMPLATES: Record<string, { name: string; exercises: string[] }> = {
  push: { name: 'Push', exercises: ['Bench press', 'Overhead press', 'Incline dumbbell press', 'Lateral raise', 'Triceps pushdown'] },
  pull: { name: 'Pull', exercises: ['Pull-up', 'Barbell row', 'Lat pulldown', 'Face pull', 'Biceps curl'] },
  legs: { name: 'Legs', exercises: ['Squat', 'Romanian deadlift', 'Leg press', 'Leg curl', 'Calf raise'] },
  full: { name: 'Full body', exercises: ['Squat', 'Bench press', 'Barbell row', 'Overhead press', 'Plank'] },
}
/** The ones that are not in the library yet, whatever their capital letters. */
export const missing = (wanted: ExerciseInput[], library: Exercise[]) => wanted.filter((item) => !library.some((own) => own.name.toLowerCase() === item.name.toLowerCase()))

export const count = (number: number, one: string, many = `${one}s`) => `${formatNumber(number)} ${number === 1 ? one : many}`
/** 75 becomes "1:15". */
export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
const duration = (seconds: number) => (seconds < 60 ? `${seconds} s` : `${clock(seconds)} min`)
const km = (metres: number) => `${formatNumber(metres / 1000)} km`

export function formatSet({ reps, weight_kg, seconds, distance_m }: SetNumbers): string {
  const parts = [weight_kg !== null && `${formatNumber(weight_kg)} kg`, reps !== null && (weight_kg === null ? count(reps, 'rep') : reps)].filter((part) => part !== false).join(' × ')
  return [parts, distance_m !== null && km(distance_m), seconds !== null && duration(seconds)].filter(Boolean).join(', ')
}

/** The measure that shows progress for each kind of exercise, in the unit people use for it. */
export const BEST: Record<Kind, { label: string; unit: string; of: (row: HistoryRow) => number | null }> = {
  weight: { label: 'Heaviest weight', unit: 'kg', of: (row) => row.top_weight_kg },
  reps: { label: 'Most repetitions', unit: 'reps', of: (row) => row.top_reps },
  time: { label: 'Longest time', unit: 'seconds', of: (row) => row.top_seconds },
  distance: { label: 'Longest distance', unit: 'km', of: (row) => (row.top_distance_m === null ? null : row.top_distance_m / 1000) },
}
export const formatBest = (kind: Kind, value: number) => `${formatNumber(value)} ${BEST[kind].unit}`
export const bestOf = (kind: Kind, rows: HistoryRow[]) => rows.reduce<number | null>((best, row) => { const value = BEST[kind].of(row); return value !== null && value > (best ?? -1) ? value : best }, null)

export interface PersonalRecord {
  exercise: Exercise
  row: HistoryRow
  value: number
  previous: number
}
/** Each time an earlier best was beaten, latest first. The first result is a starting point, not a record. */
export function recordsOf({ exercises, history }: Pick<FitnessData, 'exercises' | 'history'>): PersonalRecord[] {
  const byId = new Map(exercises.map((item) => [item.id, item]))
  const best = new Map<string, number>()
  const records: PersonalRecord[] = []
  for (const row of history) {
    const item = byId.get(row.exercise_id)
    const value = item ? BEST[item.kind].of(row) : null
    if (!item || value === null) continue
    const previous = best.get(item.id)
    if (previous !== undefined && value > previous) records.push({ exercise: item, row, value, previous })
    if (previous === undefined || value > previous) best.set(item.id, value)
  }
  return records.reverse()
}

export const completedOf = (workouts: Workout[]) => workouts.filter((workout) => workout.completed)
export const within = <T extends { performed_on: string }>(rows: T[], { from, to }: { from: string; to: string }) => rows.filter((row) => row.performed_on >= from && row.performed_on <= to)
export const minutesOf = (workouts: Workout[]) => workouts.reduce((total, workout) => total + (workout.minutes ?? 0), 0)
export const volumeOf = (rows: HistoryRow[]) => rows.reduce((total, row) => total + Number(row.volume_kg), 0)

/** One line about a workout: its time, exercises, sets and weight lifted. */
export function workoutSummary(workout: Workout, history: HistoryRow[]): string {
  const rows = history.filter((row) => row.workout_id === workout.id)
  const sets = rows.reduce((total, row) => total + row.sets, 0)
  const volume = volumeOf(rows)
  return [workout.minutes && formatMinutes(workout.minutes), rows.length > 0 && `${count(rows.length, 'exercise')}, ${count(sets, 'set')}`, volume > 0 && `${formatNumber(volume)} kg lifted`, !workout.completed && 'Not completed']
    .filter(Boolean)
    .join(' · ')
}

export const latestOf = (measurements: Measurement[], field: keyof Measurement & `${string}_${'kg' | 'cm' | 'percent'}`) => {
  const row = measurements.findLast((item) => item[field] !== null)
  return row && { day: row.measured_on, value: row[field] as number }
}

export interface GoalProgress {
  percent: number
  reached: boolean
  text: string
}
const share = (part: number, whole: number) => Math.max(0, Math.min(100, Math.floor((part / whole) * 100)))

export function progressOf(goal: Goal, data: FitnessData, today: string): GoalProgress {
  if (goal.metric === 'weekly_workouts') {
    const doneIn = (offset: number) => {
      const week = rangeOf('week', today, data.weekStartsOn, offset)
      return within(completedOf(data.workouts), { from: week.from < goal.starts_on ? goal.starts_on : week.from, to: week.to }).length
    }
    // Earlier weeks count from the first full week after the start.
    let weeks = 0
    let met = 0
    for (let offset = -1; rangeOf('week', today, data.weekStartsOn, offset).from >= goal.starts_on; offset--) {
      weeks++
      if (doneIn(offset) >= goal.target) met++
    }
    const now = doneIn(0)
    const over = goal.ends_on !== null && today > goal.ends_on
    return { percent: share(now, goal.target), reached: over && weeks > 0 && met === weeks, text: `${now} of ${count(goal.target, 'workout')} this week${weeks ? `, reached in ${met} of ${count(weeks, 'earlier week')}` : ''}` }
  }
  const item = data.exercises.find((own) => own.id === goal.exercise_id)
  const kind = item?.kind ?? 'weight'
  const current = goal.metric === 'body_weight' ? latestOf(data.measurements, 'weight_kg')?.value ?? null : bestOf(kind, data.history.filter((row) => row.exercise_id === goal.exercise_id))
  if (current === null) return { percent: 0, reached: false, text: 'Nothing recorded yet' }
  const start = goal.start_value ?? (goal.metric === 'body_weight' ? current : 0)
  const reached = start > goal.target ? current <= goal.target : current >= goal.target
  const text = goal.metric === 'body_weight' ? `Now ${formatNumber(current)} kg, goal ${formatNumber(goal.target)} kg` : `Best ${formatBest(kind, current)}, goal ${formatBest(kind, goal.target)}`
  return { percent: reached ? 100 : start === goal.target ? 0 : Math.min(99, share(current - start, goal.target - start)), reached, text }
}
