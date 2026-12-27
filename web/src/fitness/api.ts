import type { SupabaseClient } from '@supabase/supabase-js'
import { all, check } from '../lib/database'
import { UserError } from '../lib/useRemote'

/** What is recorded for each set of an exercise. */
export type Kind = 'weight' | 'reps' | 'time' | 'distance'
export interface ExerciseInput {
  name: string
  muscle_group: string | null
  kind: Kind
  notes: string
}
export interface Exercise extends ExerciseInput {
  id: string
  archived: boolean
}
/** What was done in one set, or the target for each set in a plan. */
export interface SetNumbers {
  reps: number | null
  weight_kg: number | null
  seconds: number | null
  distance_m: number | null
}
export interface PlanItem extends SetNumbers {
  exercise_id: string
  sets: number | null
  rest_seconds: number | null
}
export interface PlanInput {
  id?: string
  name: string
  notes: string
  weekdays: number[]
  exercises: PlanItem[]
}
export interface Plan extends PlanInput {
  id: string
  archived: boolean
}
export interface WorkoutSet extends SetNumbers {
  workout_id: string
  exercise_id: string
  rest_seconds: number | null
}
export interface WorkoutInput {
  id?: string
  plan_id: string | null
  name: string
  performed_on: string
  minutes: number | null
  notes: string
  sets: Omit<WorkoutSet, 'workout_id'>[]
}
export interface Workout extends Omit<WorkoutInput, 'sets'> {
  id: string
  completed: boolean
}
/** One exercise in one workout, added up. */
export interface HistoryRow {
  workout_id: string
  exercise_id: string
  performed_on: string
  sets: number
  reps: number
  top_weight_kg: number | null
  top_weight_reps: number | null
  top_reps: number | null
  volume_kg: number
  seconds: number
  top_seconds: number | null
  distance_m: number
  top_distance_m: number | null
}
export const BODY_FIELDS = {
  weight_kg: { label: 'Weight', unit: 'kg', max: 999 },
  body_fat_percent: { label: 'Body fat', unit: '%', max: 100 },
  height_cm: { label: 'Height', unit: 'cm', max: 300, min: 30 },
  neck_cm: { label: 'Neck', unit: 'cm', max: 500 },
  shoulders_cm: { label: 'Shoulders', unit: 'cm', max: 500 },
  chest_cm: { label: 'Chest', unit: 'cm', max: 500 },
  arms_cm: { label: 'Arms', unit: 'cm', max: 500 },
  waist_cm: { label: 'Waist', unit: 'cm', max: 500 },
  hips_cm: { label: 'Hips', unit: 'cm', max: 500 },
  thighs_cm: { label: 'Thighs', unit: 'cm', max: 500 },
  calves_cm: { label: 'Calves', unit: 'cm', max: 500 },
} satisfies Record<string, { label: string; unit: string; max: number; min?: number }>
export type BodyField = keyof typeof BODY_FIELDS
export const BODY_KEYS = Object.keys(BODY_FIELDS) as BodyField[]
export interface MeasurementInput extends Record<BodyField, number | null> {
  measured_on: string
  notes: string
}
export interface Measurement extends MeasurementInput {
  id: string
}
export type Pose = 'front' | 'side' | 'back' | 'other'
export interface PhotoInput {
  taken_on: string
  pose: Pose
  notes: string
}
export interface Photo extends PhotoInput {
  id: string
  path: string
}
export type Metric = 'body_weight' | 'exercise_best' | 'weekly_workouts'
export type GoalStatus = 'active' | 'achieved' | 'archived'
export interface GoalInput {
  title: string
  metric: Metric
  exercise_id: string | null
  target: number
  start_value: number | null
  starts_on: string
  ends_on: string | null
  status: GoalStatus
}
export interface Goal extends GoalInput {
  id: string
}

const SET = 'reps, weight_kg, seconds, distance_m, rest_seconds'
const BUCKET = 'attachments'

/** All reads and writes for Fitness. The database limits every one of them to the signed-in user. */
export function createFitnessApi(client: SupabaseClient, userId: string) {
  const table = (name: string) => client.from(name)
  const remove = async (name: string, id: string) => void check(await table(name).delete().eq('id', id))
  const update = async (name: string, id: string, input: object, duplicate?: string) => void check(await table(name).update(input).eq('id', id), duplicate)
  const files = client.storage.from(BUCKET)
  const sameName = 'You already have an exercise with this name.'
  const sameDay = 'You already have measurements for this day. Edit those instead.'

  return {
    weekStartsOn: async () => (check(await table('profiles').select('week_starts_on').single()) as { week_starts_on: number }).week_starts_on,

    exercises: () => all<Exercise>((from, to) => table('exercises').select('id, name, muscle_group, kind, notes, archived').order('name').order('id').range(from, to)),
    addExercises: async (input: ExerciseInput[]) => check(await table('exercises').insert(input).select('id, name'), sameName) as { id: string; name: string }[],
    updateExercise: (id: string, input: Partial<Exercise>) => update('exercises', id, input, sameName),
    removeExercise: (id: string) => remove('exercises', id),

    plans: async (): Promise<Plan[]> => {
      const [plans, items] = await Promise.all([
        all<Omit<Plan, 'exercises'>>((from, to) => table('workout_plans').select('id, name, notes, weekdays, archived').order('name').order('id').range(from, to)),
        all<PlanItem & { plan_id: string }>((from, to) => table('workout_plan_exercises').select(`plan_id, exercise_id, sets, ${SET}`).order('position').order('id').range(from, to)),
      ])
      const byPlan = Map.groupBy(items, (item) => item.plan_id)
      return plans.map((plan) => ({ ...plan, exercises: byPlan.get(plan.id) ?? [] }))
    },
    savePlan: async (plan: PlanInput) => check(await client.rpc('save_workout_plan', { plan })) as string,
    updatePlan: (id: string, input: { archived: boolean }) => update('workout_plans', id, input),
    removePlan: (id: string) => remove('workout_plans', id),

    workouts: () =>
      all<Workout>((from, to) =>
        table('workouts').select('id, plan_id, name, performed_on, minutes, notes, completed').order('performed_on', { ascending: false }).order('created_at', { ascending: false }).order('id').range(from, to),
      ),
    saveWorkout: async (workout: WorkoutInput) => check(await client.rpc('save_workout', { workout })) as string,
    removeWorkout: (id: string) => remove('workouts', id),
    /** Every set, or only those of one workout or exercise, in the order they were done. */
    sets: (filter: { workout_id?: string; exercise_id?: string } = {}) =>
      all<WorkoutSet>((from, to) => table('workout_sets').select(`workout_id, exercise_id, ${SET}`).match(filter).order('workout_id').order('position').order('id').range(from, to)),
    history: () =>
      all<HistoryRow>((from, to) =>
        table('exercise_history')
          .select('workout_id, exercise_id, performed_on, sets, reps, top_weight_kg, top_weight_reps, top_reps, volume_kg, seconds, top_seconds, distance_m, top_distance_m')
          .order('performed_on')
          .order('workout_id')
          .order('exercise_id')
          .range(from, to),
      ),

    measurements: () => all<Measurement>((from, to) => table('body_measurements').select(`id, measured_on, notes, ${BODY_KEYS.join(', ')}`).order('measured_on').range(from, to)),
    addMeasurement: async (input: MeasurementInput) => void check(await table('body_measurements').insert(input), sameDay),
    updateMeasurement: (id: string, input: MeasurementInput) => update('body_measurements', id, input, sameDay),
    removeMeasurement: (id: string) => remove('body_measurements', id),

    photos: () => all<Photo>((from, to) => table('progress_photos').select('id, taken_on, pose, notes, path').order('taken_on', { ascending: false }).order('created_at', { ascending: false }).order('id').range(from, to)),
    addPhoto: async (input: PhotoInput, picture: Blob) => {
      const path = `${userId}/photos/${crypto.randomUUID()}`
      check(await files.upload(path, await picture.arrayBuffer(), { contentType: 'image/jpeg' }))
      try {
        check(await table('progress_photos').insert({ ...input, path }))
      } catch (error) {
        await files.remove([path])
        throw error
      }
    },
    updatePhoto: (id: string, input: PhotoInput) => update('progress_photos', id, input),
    removePhoto: async ({ id, path }: Photo) => {
      check(await files.remove([path]))
      await remove('progress_photos', id)
    },
    /** The picture itself, as text an image element can show. There is no public address for it. */
    readPhoto: async (path: string) => {
      const picture = check<Blob>(await files.download(path))
      return new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result))
        reader.onerror = () => reject(new UserError('This photo could not be opened.'))
        reader.readAsDataURL(new Blob([picture], { type: 'image/jpeg' }))
      })
    },

    goals: () =>
      all<Goal>((from, to) =>
        table('goals').select('id, title, metric, exercise_id, target, start_value, starts_on, ends_on, status').eq('module', 'fitness').order('created_at').order('id').range(from, to),
      ),
    addGoal: async (input: GoalInput) => void check(await table('goals').insert({ ...input, module: 'fitness', period: input.metric === 'weekly_workouts' ? 'weekly' : 'once' })),
    updateGoal: (id: string, input: Partial<GoalInput>) => update('goals', id, input),
    removeGoal: (id: string) => remove('goals', id),
  }
}

export type FitnessApi = ReturnType<typeof createFitnessApi>
