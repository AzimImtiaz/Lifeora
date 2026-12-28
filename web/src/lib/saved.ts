import type { SupabaseClient } from '@supabase/supabase-js'
import { readStorage, writeStorage } from './storage'

/** What was loaded before, shown at once while the newest is on its way. */
export interface Saved<T> {
  read: () => { data: T; at: number } | undefined
  write: (data: T) => void
}

const PREFIX = 'lifeora-seen:'
const VERSION = 1
/** Older than this says little about today. */
const MAX_AGE = 7 * 86_400_000
/** Lives as long as the app is open and belongs to one connection, so nothing can reach another account. */
const memory = new WeakMap<SupabaseClient, Map<string, { data: unknown; at: number }>>()

/**
 * Remembers an answer while the app is open. With `device`, also until the next visit.
 * Money, tuition, health and food are never kept on the device; see docs/startup.md.
 */
export function remember<T>(client: SupabaseClient, userId: string, name: string, { device = false } = {}): Saved<T> {
  const key = `${PREFIX}${userId}:${name}`
  const own = memory.get(client) ?? new Map<string, { data: unknown; at: number }>()
  memory.set(client, own)
  return {
    read: () => {
      const known = own.get(key)
      if (known) return known as { data: T; at: number }
      if (!device) return undefined
      try {
        const kept = JSON.parse(readStorage(key) ?? 'null') as { version: number; at: number; data: T } | null
        if (kept?.version === VERSION && Date.now() - kept.at < MAX_AGE) return { data: kept.data, at: kept.at }
      } catch {
        // A damaged copy is replaced by the next answer.
      }
      return undefined
    },
    write: (data) => {
      const at = Date.now()
      own.set(key, { data, at })
      if (device) writeStorage(key, JSON.stringify({ version: VERSION, at, data }))
    },
  }
}

/** Removes the remembered answers from this device, except those of `userId`. */
export function forgetSaved(client: SupabaseClient, userId?: string) {
  const own = memory.get(client)
  const foreign = (key: string) => key.startsWith(PREFIX) && !(userId && key.startsWith(`${PREFIX}${userId}:`))
  for (const key of [...(own?.keys() ?? [])]) if (foreign(key)) own?.delete(key)
  try {
    for (const key of Object.keys(localStorage)) if (foreign(key)) localStorage.removeItem(key)
  } catch {
    // Without storage nothing was kept.
  }
}
