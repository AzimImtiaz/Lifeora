import type { SupabaseClient } from '@supabase/supabase-js'
import { all, check } from '../lib/database'
import { addOrWait } from '../lib/waiting'

export type FieldType = 'text' | 'long_text' | 'number' | 'currency' | 'date' | 'time' | 'checkbox' | 'dropdown'
export type Frequency = 'daily' | 'weekly' | 'monthly' | 'custom'
export type Value = string | number | boolean
export interface TrackerInput {
  name: string
  description: string
  category: string
  frequency: Frequency
  every_days: number | null
}
export interface Tracker {
  id: string
  name: string
  description: string
  category_id: string | null
  category_name: string | null
  frequency: Frequency
  every_days: number | null
  archived: boolean
  records: number
  last_on: string | null
}
export interface FieldInput {
  label: string
  type: FieldType
  required: boolean
  unit: string | null
  options: string[]
}
export interface TrackerField extends FieldInput {
  id: string
  position: number
  archived: boolean
}
export interface TrackerRecord {
  id: string
  recorded_on: string
  data: Record<string, Value>
}
export type GoalPeriod = 'once' | 'daily' | 'weekly' | 'monthly' | 'yearly'
export interface TrackerGoalInput {
  title: string
  /** Counts the records, or adds up one field. */
  metric: 'records' | 'total'
  tracker_field_id: string | null
  target: number
  period: GoalPeriod
}
export interface TrackerGoal extends TrackerGoalInput {
  id: string
  starts_on: string
}

const COLUMNS = 'id, name, description, category_id, category_name, frequency, every_days, archived, records, last_on'
const SAME_CATEGORY = 'You already have a category with this name.'

/** All reads and writes for custom trackers. The database limits every one of them to the signed-in user. */
export function createTrackersApi(client: SupabaseClient) {
  const table = (name: string) => client.from(name)
  const remove = async (name: string, id: string) => void check(await table(name).delete().eq('id', id))
  /** Finds the category with this name, or adds it. */
  async function categoryId(name: string): Promise<string | null> {
    if (!name) return null
    const find = async () => (check(await table('tracker_categories').select('id').eq('name', name).limit(1)) as { id: string }[])[0]?.id
    return (await find()) ?? (check(await table('tracker_categories').insert({ name }).select('id').single(), SAME_CATEGORY) as { id: string }).id
  }
  const row = async ({ category, ...input }: TrackerInput) => ({ ...input, category_id: await categoryId(category) })
  const fieldRow = (tracker_id: string, input: FieldInput, position: number) => ({ ...input, tracker_id, position })
  return {
    trackers: () => all<Tracker>((from, to) => table('tracker_status').select(COLUMNS).order('name').order('id').range(from, to)),
    tracker: async (id: string) => (check(await table('tracker_status').select(COLUMNS).eq('id', id)) as Tracker[])[0] ?? null,
    addTracker: async (input: TrackerInput, fields: FieldInput[]) => {
      const { id } = check(await table('trackers').insert(await row(input)).select('id').single()) as { id: string }
      try {
        check(await table('tracker_fields').insert(fields.map((field, index) => fieldRow(id, field, index))))
      } catch (error) {
        // A tracker without its fields would be of no use.
        await table('trackers').delete().eq('id', id)
        throw error
      }
      return id
    },
    updateTracker: async (id: string, input: TrackerInput) => void check(await table('trackers').update(await row(input)).eq('id', id)),
    archiveTracker: async (id: string, archived: boolean) => void check(await table('trackers').update({ archived }).eq('id', id)),
    removeTracker: (id: string) => remove('trackers', id),

    fields: async (tracker: string) => check(await table('tracker_fields').select('id, label, type, required, unit, options, position, archived').eq('tracker_id', tracker).order('position').order('created_at').order('id')) as TrackerField[],
    addField: async (tracker: string, input: FieldInput, position: number) => void check(await table('tracker_fields').insert(fieldRow(tracker, input, position))),
    updateField: async (id: string, input: Partial<Omit<TrackerField, 'id' | 'type'>>) => void check(await table('tracker_fields').update(input).eq('id', id)),
    removeField: (id: string) => remove('tracker_fields', id),

    /** Newest first. */
    records: (tracker: string) =>
      all<TrackerRecord>((from, to) => table('tracker_records').select('id, recorded_on, data').eq('tracker_id', tracker).order('recorded_on', { ascending: false }).order('created_at', { ascending: false }).order('id').range(from, to)),
    addRecord: (tracker_id: string, input: Omit<TrackerRecord, 'id'>) => addOrWait(client, 'tracker_records', { ...input, tracker_id }),
    updateRecord: async (id: string, input: Omit<TrackerRecord, 'id'>) => void check(await table('tracker_records').update(input).eq('id', id)),
    removeRecord: (id: string) => remove('tracker_records', id),

    goals: async (tracker: string) => check(await table('goals').select('id, title, metric, tracker_field_id, target, period, starts_on').eq('tracker_id', tracker).eq('status', 'active').order('created_at').order('id')) as TrackerGoal[],
    addGoal: async (tracker_id: string, starts_on: string, input: TrackerGoalInput) => void check(await table('goals').insert({ ...input, tracker_id, starts_on, module: 'tracker' })),
    updateGoal: async (id: string, input: TrackerGoalInput) => void check(await table('goals').update(input).eq('id', id)),
    removeGoal: (id: string) => remove('goals', id),
  }
}
export type TrackersApi = ReturnType<typeof createTrackersApi>
