import { readStorage, writeStorage } from '../lib/storage'

/** Whose entries are locked on this phone, and after how many minutes away. Fingerprints stay with the phone; LIFEORA only hears yes or no. */
const KEY = 'lifeora-app-lock'
export const DELAYS = [0, 1, 5, 15]
export interface LockSettings {
  on: boolean
  minutes: number
}

function everyone(): Record<string, LockSettings> {
  try {
    const saved: unknown = JSON.parse(readStorage(KEY) ?? '{}')
    return typeof saved === 'object' && saved !== null ? (saved as Record<string, LockSettings>) : {}
  } catch {
    return {}
  }
}
export function readLock(userId: string): LockSettings {
  const own = everyone()[userId]
  return { on: own?.on === true, minutes: DELAYS.includes(own?.minutes ?? -1) ? (own as LockSettings).minutes : 0 }
}
export const saveLock = (userId: string, settings: LockSettings) => writeStorage(KEY, JSON.stringify({ ...everyone(), [userId]: settings }))
