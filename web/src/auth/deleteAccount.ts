import type { SupabaseClient } from '@supabase/supabase-js'
import { callServer, provePassword, removeFiles } from './proof'

const MISSING = 'Deleting accounts is not set up in this LIFEORA database yet. Its owner needs to apply the latest migration.'

/** Deletes the signed-in account. */
export async function deleteAccount(client: SupabaseClient, email: string, password: string) {
  await provePassword(client, email, password)
  // Files first: once the account is gone, nobody could delete them any more.
  await removeFiles(client, MISSING, 'Your files could not all be deleted, so the account is still there. Try again in a moment.')
  await callServer(client, 'delete_my_account', MISSING)
  await client.auth.signOut({ scope: 'local' })
}
