import type { SupabaseClient } from '@supabase/supabase-js'
import { forgetOwnKeys } from '../ai/ownKeys'
import { writeKept } from '../islamic/tasbih'
import { clearWaiting } from '../lib/waiting'
import { offlineOf } from '../offline/offline'
import { rememberedUser } from './client'
import { callServer, provePassword, removeFiles } from './proof'

const MISSING = 'Deleting accounts is not set up in this LIFEORA database yet. Its owner needs to apply the latest migration.'

/** Deletes the signed-in account. */
export async function deleteAccount(client: SupabaseClient, email: string, password: string) {
  const user = rememberedUser(client)
  await provePassword(client, email, password)
  // Files first: once the account is gone, nobody could delete them any more.
  await removeFiles(client, MISSING, 'Your files could not all be deleted, so the account is still there. Try again in a moment.')
  await callServer(client, 'delete_my_account', MISSING)
  if (user) {
    clearWaiting(user.id)
    writeKept(user.id, {})
    await offlineOf(client)?.forgetAll(user.id, false)
    await forgetOwnKeys(user.id).catch(() => undefined)
  }
  await client.auth.signOut({ scope: 'local' })
}
