import type { SupabaseClient } from '@supabase/supabase-js'
import { rememberedUser } from '../auth/client'
import { offlineOf } from '../offline/offline'
import { check, type Answer } from './database'
import { readStorage } from './storage'

/** What can be written down without a connection. Everything else needs the server's answer. */
export type WaitingTable = 'tasks' | 'study_plans' | 'study_sessions' | 'assignments' | 'transactions' | 'meals' | 'water_logs' | 'tracker_records'
type Row = Record<string, unknown> & { id: string }
export interface Waiting {
  id: string
  table: WaitingTable
  rows: Row[]
  at: number
  /** Why the server refused it. It stays until the person decides. */
  problem?: string
}

const PREFIX = 'lifeora-waiting:'
const CHANGED = 'lifeora-waiting-changed'
/** Sent after entries have reached the server, so that open pages show them. */
export const SYNCED = 'lifeora-synced'
/** Later than this, an entry is kept on the device instead. Its number stops it from being saved twice if the first attempt arrives after all. */
const PATIENCE = 8000

const keyOf = (userId: string) => PREFIX + userId

export function readWaiting(userId: string): Waiting[] {
  try {
    const kept = JSON.parse(readStorage(keyOf(userId)) ?? '[]') as Waiting[]
    return Array.isArray(kept) ? kept : []
  } catch {
    return []
  }
}

/** False when this device cannot keep it. Losing an entry silently would be worse than an error. */
function writeWaiting(userId: string, items: Waiting[]) {
  try {
    if (items.length) localStorage.setItem(keyOf(userId), JSON.stringify(items))
    else localStorage.removeItem(keyOf(userId))
  } catch {
    return false
  }
  window.dispatchEvent(new Event(CHANGED))
  return true
}

export const removeWaiting = (userId: string, id: string) => void writeWaiting(userId, readWaiting(userId).filter((item) => item.id !== id))
export const clearWaiting = (userId: string) => void writeWaiting(userId, [])

export function watchWaiting(onChange: () => void) {
  window.addEventListener(CHANGED, onChange)
  window.addEventListener('storage', onChange)
  return () => {
    window.removeEventListener(CHANGED, onChange)
    window.removeEventListener('storage', onChange)
  }
}

const NO_ANSWER = { data: null, error: { message: 'fetch: no answer in time' } }
const unreachable = ({ error }: Answer<unknown>) => !!error && !error.code && /fetch|network|abort/i.test(error.message)

async function insert(client: SupabaseClient, table: WaitingTable, rows: object[]): Promise<Answer<unknown>> {
  // With a copy on this device, the answer comes from there.
  if (offlineOf(client)?.read().copiedAt) return client.from(table).insert(rows)
  if (!navigator.onLine) return NO_ANSWER
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<Answer<unknown>>((resolve) => (timer = setTimeout(() => resolve(NO_ANSWER), PATIENCE)))
  try {
    return await Promise.race([Promise.resolve(client.from(table).insert(rows)) as Promise<Answer<unknown>>, late])
  } finally {
    clearTimeout(timer)
  }
}

/** Saves new entries, or keeps them on this device until the server can be reached. A refusal by the server is thrown as usual. */
export async function addOrWait(client: SupabaseClient, table: WaitingTable, input: object | object[], duplicate?: string): Promise<void> {
  const rows = [input].flat().map((row) => ({ id: crypto.randomUUID(), ...row }) as Row)
  if (!rows.length) return
  const user = rememberedUser(client)?.id
  const answer = await insert(client, table, rows)
  if (unreachable(answer) && user && writeWaiting(user, [...readWaiting(user), { id: crypto.randomUUID(), table, rows, at: Date.now() }])) return
  check(answer, duplicate)
}

let sending: Promise<number> | undefined
let again = false

/** Sends what waits, oldest first. Returns how many arrived. */
export function sendWaiting(client: SupabaseClient, userId: string): Promise<number> {
  // The connection may have returned during an attempt that is about to fail, so another one follows.
  again = !!sending
  sending ??= sendAll(client, userId).finally(() => (sending = undefined))
  return sending
}

async function sendAll(client: SupabaseClient, userId: string) {
  let arrived = await send(client, userId)
  while (again) {
    again = false
    arrived += await send(client, userId)
  }
  return arrived
}

async function send(client: SupabaseClient, userId: string) {
  let arrived = 0
  for (const { id, table, rows } of readWaiting(userId)) {
    // Removed by the person in the meantime.
    if (!readWaiting(userId).some((item) => item.id === id)) continue
    // With the owner's number in it, the database refuses the entry if somebody else is signed in by now.
    const answer = await insert(client, table, rows.map((row) => ({ ...row, user_id: userId })))
    const { error } = answer
    // The first attempt had arrived, only its answer had not.
    const known = error?.code === '23505' && error.message.includes(`"${table}_pkey"`)
    if (!error || known) {
      removeWaiting(userId, id)
      arrived++
      continue
    }
    // No connection, no valid sign-in, or trouble on the server: later.
    if (!/^(22|23)/.test(error.code ?? '')) break
    let problem = 'The server did not accept it.'
    try {
      check(answer)
    } catch (reason) {
      problem = (reason as Error).message
    }
    writeWaiting(userId, readWaiting(userId).map((item) => (item.id === id ? { ...item, problem } : item)))
  }
  if (arrived) window.dispatchEvent(new Event(SYNCED))
  return arrived
}
