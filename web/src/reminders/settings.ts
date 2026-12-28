import { readStorage, writeStorage } from '../lib/storage'

/** What a reminder may count. Each belongs to a section of the app. */
export const TOPICS = { tasks: 'Tasks that are due or overdue', study: 'Study plans, exams and assignments', tuition: 'Classes you teach', fitness: 'Planned workouts', money: 'Payments and debts that are due', trackers: 'Trackers that are due' }
export type Topic = keyof typeof TOPICS
export interface ReminderSettings {
  on: boolean
  /** HH:MM on the clock of the phone, wherever it is. */
  time: string
  topics: Topic[]
  /** Also on days without anything planned. */
  always: boolean
}

/** Kept on this phone for each account, because every phone sends its own reminders. */
const KEY = 'lifeora-daily-reminder'
const DEFAULTS: ReminderSettings = { on: false, time: '08:00', topics: Object.keys(TOPICS) as Topic[], always: true }
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

function everyone(): Record<string, unknown> {
  try {
    const saved: unknown = JSON.parse(readStorage(KEY) ?? '{}')
    return isObject(saved) ? saved : {}
  } catch {
    return {}
  }
}

export function readReminders(userId: string): ReminderSettings {
  const own = everyone()[userId]
  if (!isObject(own)) return DEFAULTS
  return {
    on: own.on === true,
    time: typeof own.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(own.time) ? own.time : DEFAULTS.time,
    topics: Array.isArray(own.topics) ? DEFAULTS.topics.filter((topic) => (own.topics as unknown[]).includes(topic)) : DEFAULTS.topics,
    always: own.always !== false,
  }
}
export const saveReminders = (userId: string, settings: ReminderSettings) => writeStorage(KEY, JSON.stringify({ ...everyone(), [userId]: settings }))
