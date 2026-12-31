import type { SupabaseClient } from '@supabase/supabase-js'
import { readStorage, writeStorage } from '../lib/storage'
import { UserError, userMessage } from '../lib/useRemote'
import { removeFromDocuments, saveInDocuments } from '../native'
import { createBackupApi } from './api'
import { secretOf } from './format'
import { addToHistory, readHistory, removeFromHistory } from './history'
import { saveReminder } from './reminder'
import { fileName } from './shared'
import { forgetKey, keepKey, readKey } from './vault'

/** Automatic backups of the Android app: made when it is opened and one is due, and saved on the phone. */
const KEY = 'lifeora-backup-automatic'
export const KEPT = 5
export const FOLDER = 'Automatic'
export interface Automatic {
  often: 'off' | 'daily' | 'weekly'
  /** Why the last attempt did not work. */
  problem?: string
}
const HOUR = 3_600_000
/** A little less than the full time, so that opening the app a bit earlier than yesterday counts. */
const EVERY = { daily: 20 * HOUR, weekly: 7 * 24 * HOUR - 4 * HOUR }

function everyone(): Record<string, Automatic> {
  try {
    const saved: unknown = JSON.parse(readStorage(KEY) ?? '{}')
    return typeof saved === 'object' && saved !== null ? (saved as Record<string, Automatic>) : {}
  } catch {
    return {}
  }
}
export function readAutomatic(userId: string): Automatic {
  const own = everyone()[userId]
  return own?.often === 'daily' || own?.often === 'weekly' ? { often: own.often, ...(typeof own.problem === 'string' && { problem: own.problem }) } : { often: 'off' }
}
const save = (userId: string, next: Automatic) => writeStorage(KEY, JSON.stringify({ ...everyone(), [userId]: next }))

/** Whether the person has turned them on or off before on this phone. */
export const wasAsked = (userId: string) => Object.hasOwn(everyone(), userId)

export function automaticDue(userId: string, now = Date.now()) {
  const { often } = readAutomatic(userId)
  if (often === 'off') return false
  const last = readHistory(userId).find((past) => past.place === 'automatic')
  return !last || now < Date.parse(last.at) || now - Date.parse(last.at) >= EVERY[often]
}

let running: Promise<void> | undefined
/** Makes one now. Two at once would save the same thing twice, so a second call waits for the first. */
export function backUpNow(client: SupabaseClient, userId: string, tell: (step: string) => void = () => undefined): Promise<void> {
  running ??= make(client, userId, tell).finally(() => (running = undefined))
  return running
}

async function make(client: SupabaseClient, userId: string, tell: (step: string) => void) {
  try {
    const key = await readKey(userId)
    if (!key) throw new UserError('The key for automatic backups is gone from this phone. Turn them off and on again.')
    const made = await createBackupApi(client, userId).create(key, tell)
    // An empty account must not push out backups that hold something.
    if (!made.entries) return
    const path = `${FOLDER}/${fileName(made.created)}`
    try {
      await saveInDocuments(path, made.blob)
    } catch {
      throw new UserError('The phone could not save the backup. Check its free space.')
    }
    const at = made.created.toISOString()
    addToHistory(userId, { at, place: 'automatic', name: fileName(made.created), entries: made.entries, files: made.files, size: made.blob.size, path })
    saveReminder(userId, { last: at })
    save(userId, { often: readAutomatic(userId).often })
    // Only files that automatic backups made themselves, and only after the new one is safe.
    for (const { path: old } of readHistory(userId).filter((past) => past.place === 'automatic').slice(KEPT)) {
      if (!old) continue
      await removeFromDocuments(old).catch(() => undefined)
      removeFromHistory(userId, old)
    }
  } catch (error) {
    const { often } = readAutomatic(userId)
    if (often !== 'off') save(userId, { often, problem: userMessage(error) })
    throw error
  }
}

/** The first one is made at once, so it is certain that they work. */
export async function turnOnAutomatic(client: SupabaseClient, userId: string, password: string, often: 'daily' | 'weekly', tell: (step: string) => void) {
  const asked = wasAsked(userId)
  await keepKey(userId, await secretOf(password))
  save(userId, { often })
  try {
    await backUpNow(client, userId, tell)
  } catch (error) {
    await turnOffAutomatic(userId)
    // It was wanted, so the dashboard offers it again.
    if (!asked) writeStorage(KEY, JSON.stringify(Object.fromEntries(Object.entries(everyone()).filter(([id]) => id !== userId))))
    throw error
  }
}
/** The backups that were made stay. */
export async function turnOffAutomatic(userId: string) {
  save(userId, { often: 'off' })
  await forgetKey(userId).catch(() => undefined)
}
