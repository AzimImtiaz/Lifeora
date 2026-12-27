import { describe, expect, it } from 'vitest'
import { scaleOf } from '../components/LineChart'
import type { Exercise, Goal, HistoryRow, Measurement, Workout } from './api'
import { numberIn } from '../lib/numbers'
import { draftFromPlan, draftFromSets, emptyDraft, groupSets, lastTime, newGroup, parseDraft, storeDraft, toNumbers, toText, toWorkout } from './draft'
import { clock, formatSet, progressOf, recordsOf, type FitnessData } from './shared'

const exercise = (values: Partial<Exercise>): Exercise => ({ id: 'bench', name: 'Bench press', muscle_group: 'Chest', kind: 'weight', notes: '', archived: false, ...values })
const row = (performed_on: string, values: Partial<HistoryRow>): HistoryRow => ({
  workout_id: performed_on, exercise_id: 'bench', performed_on, sets: 1, reps: 5, top_weight_kg: null, top_weight_reps: null, top_reps: null, volume_kg: 0, seconds: 0, top_seconds: null, distance_m: 0, top_distance_m: null, ...values,
})
const workout = (performed_on: string, completed = true): Workout => ({ id: performed_on, plan_id: null, name: 'Push', performed_on, minutes: null, notes: '', completed })
const data = (values: Partial<FitnessData>): FitnessData => ({ exercises: [exercise({})], plans: [], workouts: [], history: [], measurements: [], goals: [], weekStartsOn: 0, ...values })
const goal = (values: Partial<Goal>): Goal => ({ id: 'g', title: 'Goal', metric: 'body_weight', exercise_id: null, target: 70, start_value: 80, starts_on: '2026-12-01', ends_on: null, status: 'active', ...values })
const text = { weight: '', reps: '', seconds: '', km: '', minutes: '' }
const TODAY = '2026-12-27'

it('reads typed numbers strictly', () => {
  const rule = { max: 100, decimals: 1 }
  expect(['', ' 7.5 ', '7,5', '0', '101', '1.25', '-1', '1e2', 'x'].map((typed) => numberIn(typed, rule))).toEqual([null, 7.5, 7.5, undefined, undefined, undefined, undefined, undefined, undefined])
  expect(numberIn('0', { ...rule, zero: true })).toBe(0)
})

it('converts sets to what is saved and back', () => {
  expect(toNumbers('weight', { ...text, weight: '42.5', reps: '8' })).toEqual({ weight_kg: 42.5, reps: 8, seconds: null, distance_m: null })
  expect(toNumbers('distance', { ...text, km: '5.25', minutes: '28.5' })).toEqual({ weight_kg: null, reps: null, seconds: 1710, distance_m: 5250 })
  expect(toText({ weight_kg: null, reps: null, seconds: 1710, distance_m: 5250 })).toMatchObject({ km: '5.25', minutes: '28.5' })
  // Numbers of another kind of exercise are left out.
  expect(toNumbers('reps', { ...text, weight: '10', reps: '3' })).toMatchObject({ weight_kg: null, reps: 3 })
  expect(toNumbers('weight', { ...text, weight: '40' })).toContain('repetitions')
  expect(toNumbers('weight', { ...text, weight: '40' }, true)).toMatchObject({ weight_kg: 40, reps: null })
  expect(toNumbers('distance', text)).toBe('a distance or the minutes')
})

it('describes sets in plain units', () => {
  const none = { reps: null, weight_kg: null, seconds: null, distance_m: null }
  expect([{ ...none, reps: 8, weight_kg: 42.5 }, { ...none, reps: 1 }, { ...none, seconds: 45 }, { ...none, seconds: 90 }, { ...none, seconds: 1710, distance_m: 5250 }].map(formatSet)).toEqual(['42.5 kg × 8', '1 rep', '45 s', '1:30 min', '5.25 km, 28:30 min'])
  expect(clock(3605)).toBe('60:05')
})

describe('workout drafts', () => {
  const plan = { id: 'p', name: 'Push', notes: '', weekdays: [], archived: false, exercises: [{ exercise_id: 'bench', sets: 3, reps: 8, weight_kg: null, seconds: null, distance_m: null, rest_seconds: 90 }] }
  const known = data({ history: [row('2026-12-20', { top_weight_kg: 40, top_weight_reps: 8 }), row('2026-12-22', { top_weight_kg: 42.5, top_weight_reps: 6 })] })

  it('fills a planned set with the last weight', () => {
    const draft = draftFromPlan(plan, known, TODAY, 0)
    expect(draft.groups[0]).toMatchObject({ rest: '90', sets: [{ weight: '42.5', reps: '8', done: false }, {}, {}] })
    expect(lastTime(exercise({}), known, '2026-12-22')?.top_weight_kg).toBe(40)
  })

  it('saves only finished sets and explains what is wrong', () => {
    const draft = draftFromPlan(plan, known, TODAY, 0)
    const [first, second] = draft.groups[0]?.sets ?? []
    if (!first || !second) throw new Error('No sets')
    first.done = true
    expect(toWorkout(draft, known.exercises, 45 * 60_000)).toMatchObject({ plan_id: 'p', minutes: 45, sets: [{ exercise_id: 'bench', weight_kg: 42.5, reps: 8, rest_seconds: 90 }] })
    second.done = true
    second.reps = 'x'
    expect(toWorkout(draft, known.exercises, 0)).toBe('Bench press, set 2: enter the repetitions, up to 1,000.')
    expect(toWorkout({ ...emptyDraft(TODAY), name: ' ' }, [], 0)).toBe('Enter a name for the workout.')
    expect(toWorkout({ ...emptyDraft(TODAY), name: 'Walk' }, [], 0)).toBe('Mark at least one set as done, or enter the duration.')
    expect(toWorkout({ ...emptyDraft(TODAY), name: 'Walk', minutes: '30' }, [], 0)).toMatchObject({ minutes: 30, sets: [] })
  })

  it('keeps the same exercise done twice apart', () => {
    const set = (exercise_id: string, reps: number) => ({ exercise_id, reps, weight_kg: null, seconds: null, distance_m: null, rest_seconds: null })
    const sets = [set('a', 1), set('a', 2), set('b', 3), set('a', 4)]
    expect(groupSets(sets).map((group) => group.sets.map((item) => item.reps))).toEqual([[1, 2], [3], [4]])
    expect(draftFromSets(workout(TODAY), sets, true).groups).toHaveLength(3)
  })

  it('is restored only for the same person', () => {
    const draft = { ...emptyDraft(TODAY), groups: [newGroup(exercise({}), known)] }
    expect(parseDraft(storeDraft('me', draft), 'me')).toEqual(draft)
    for (const stored of [storeDraft('me', draft), '', null, '{}', 'null']) expect(parseDraft(stored, 'someone else')).toBeNull()
  })
})

it('counts a record only when an earlier best is beaten', () => {
  const history = [40, 40, 45, 42, 50].map((top_weight_kg, index) => row(`2026-12-0${index + 1}`, { top_weight_kg }))
  expect(recordsOf(data({ history })).map((record) => [record.value, record.previous])).toEqual([[50, 45], [45, 40]])
})

describe('goals', () => {
  const weights = (...values: number[]) => values.map((weight_kg, index) => ({ measured_on: `2026-12-0${index + 1}`, weight_kg }) as Measurement)

  it('measures weight in both directions', () => {
    expect(progressOf(goal({}), data({ measurements: weights(80, 77.5) }), TODAY)).toMatchObject({ percent: 25, reached: false })
    expect(progressOf(goal({}), data({ measurements: weights(80, 69) }), TODAY)).toMatchObject({ percent: 100, reached: true })
    expect(progressOf(goal({}), data({ measurements: weights(80, 85) }), TODAY)).toMatchObject({ percent: 0, reached: false })
    expect(progressOf(goal({ start_value: 60 }), data({ measurements: weights(60, 65) }), TODAY)).toMatchObject({ percent: 50, reached: false })
    expect(progressOf(goal({}), data({}), TODAY).text).toBe('Nothing recorded yet')
  })

  it('measures strength from the starting point', () => {
    const strength = goal({ metric: 'exercise_best', exercise_id: 'bench', target: 60, start_value: 40 })
    expect(progressOf(strength, data({ history: [row('2026-12-02', { top_weight_kg: 50 })] }), TODAY)).toMatchObject({ percent: 50, text: 'Best 50 kg, goal 60 kg' })
  })

  it('counts full weeks for a training goal', () => {
    // Weeks start on Sunday: 6, 13 and 20 December. The goal began in the middle of an earlier week.
    const workouts = ['2026-12-07', '2026-12-09', '2026-12-15', '2026-12-21', '2026-12-22', '2026-12-27'].map((day) => workout(day))
    const weekly = goal({ metric: 'weekly_workouts', target: 2, start_value: null, starts_on: '2026-12-03' })
    expect(progressOf(weekly, data({ workouts: [...workouts, workout('2026-12-28', false)] }), TODAY)).toEqual({ percent: 50, reached: false, text: '1 of 2 workouts this week, reached in 2 of 3 earlier weeks' })
    expect(progressOf({ ...weekly, starts_on: '2026-12-20', ends_on: '2026-12-26' }, data({ workouts }), TODAY).reached).toBe(true)
  })
})

it('chooses round chart steps that cover all values', () => {
  for (const values of [[70], [68.2, 71.9], [40, 100], [0.2, 0.9], [0, 0]]) {
    const ticks = scaleOf(values)
    expect(ticks.length).toBeGreaterThan(1)
    expect(ticks.length).toBeLessThanOrEqual(6)
    expect(ticks[0]).toBeLessThanOrEqual(Math.min(...values))
    expect(ticks.at(-1)).toBeGreaterThanOrEqual(Math.max(...values))
  }
})
