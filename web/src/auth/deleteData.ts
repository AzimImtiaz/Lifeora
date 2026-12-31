import type { SupabaseClient } from '@supabase/supabase-js'
import { forgetOwnKeys } from '../ai/ownKeys'
import { turnOffAutomatic } from '../backup/automatic'
import { clearDraft } from '../fitness/draft'
import { forgetSaved } from '../lib/saved'
import { writeKept } from '../islamic/tasbih'
import { clearWaiting } from '../lib/waiting'
import { isNative } from '../native'
import { offlineOf } from '../offline/offline'
import { callServer, provePassword, removeFiles } from './proof'

const MISSING = 'Deleting all data is not set up in this LIFEORA database yet, so nothing was deleted. Its owner needs to apply the latest migration.'

/** Deletes every entry and file of the person who is signed in. The account stays. */
export async function deleteAllData(client: SupabaseClient, userId: string, email: string, password: string): Promise<number> {
  await provePassword(client, email, password)
  // An automatic backup of the empty account would be useless, and the earlier ones have to stay.
  await turnOffAutomatic(userId)
  // Entries first, all of them in one step. Files can be deleted later as well, because the account is still there.
  const removed = await callServer<number>(client, 'delete_my_data', MISSING)
  forgetSaved(client)
  await offlineOf(client)?.forgetAll(userId, true)
  clearWaiting(userId)
  writeKept(userId, {})
  await forgetOwnKeys(userId).catch(() => undefined)
  clearDraft()
  await removeFiles(client, MISSING, 'Your entries are deleted, but some files are not yet. Try again in a moment to delete them too.')
  if (isNative()) {
    const { renewReminders } = await import('../reminders/phone')
    // If this fails, opening the app next time makes the new plan.
    await renewReminders(client, userId).catch(() => undefined)
  }
  // The look and the counts in the menu are read again.
  window.dispatchEvent(new Event('focus'))
  return removed
}
