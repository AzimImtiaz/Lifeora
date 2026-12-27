import { readStorage, writeStorage } from '../lib/storage'

/** When this person last saved a backup from this device, and how often to be reminded. Only on this device. */
const KEY = 'lifeora-backup-reminder'
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
export type Often = 'off' | 'daily' | 'weekly'
export interface Reminder {
  often: Often
  last: string | null
}
const DAYS: Record<Often, number> = { off: Infinity, daily: 1, weekly: 7 }

function everyone(): Record<string, unknown> {
  try {
    const saved: unknown = JSON.parse(readStorage(KEY) ?? '{}')
    return isObject(saved) ? saved : {}
  } catch {
    return {}
  }
}
export function readReminder(userId: string): Reminder {
  const own = everyone()[userId]
  const { often, last } = isObject(own) ? own : {}
  return { often: often === 'daily' || often === 'weekly' ? often : 'off', last: typeof last === 'string' && !Number.isNaN(Date.parse(last)) ? last : null }
}
export function saveReminder(userId: string, change: Partial<Reminder>): Reminder {
  const next = { ...readReminder(userId), ...change }
  writeStorage(KEY, JSON.stringify({ ...everyone(), [userId]: next }))
  return next
}
export const backupDue = ({ often, last }: Reminder, now = Date.now()) => often !== 'off' && (!last || now - Date.parse(last) >= DAYS[often] * 86_400_000)
