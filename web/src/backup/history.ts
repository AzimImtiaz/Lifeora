import { readStorage, writeStorage } from '../lib/storage'

/** The backups made on this device. The list holds no entries, only when and where. */
const KEY = 'lifeora-backup-history'
const MOST = 30
export type Place = 'automatic' | 'device' | 'shared' | 'drive'
export interface PastBackup {
  at: string
  place: Place
  name: string
  entries: number
  files: number
  size: number
  /** Where it is in the phone's folder Documents. Only the Android app can open it again by itself. */
  path?: string
}

const isPast = (value: unknown): value is PastBackup => typeof value === 'object' && value !== null && typeof (value as PastBackup).at === 'string' && typeof (value as PastBackup).name === 'string'
function everyone(): Record<string, unknown> {
  try {
    const saved: unknown = JSON.parse(readStorage(KEY) ?? '{}')
    return typeof saved === 'object' && saved !== null ? (saved as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}
/** Newest first. */
export function readHistory(userId: string): PastBackup[] {
  const own = everyone()[userId]
  return Array.isArray(own) ? own.filter(isPast) : []
}
const write = (userId: string, list: PastBackup[]) => writeStorage(KEY, JSON.stringify({ ...everyone(), [userId]: list.slice(0, MOST) }))
export const addToHistory = (userId: string, past: PastBackup) => write(userId, [past, ...readHistory(userId)])
export const removeFromHistory = (userId: string, path: string) => write(userId, readHistory(userId).filter((past) => past.path !== path))
