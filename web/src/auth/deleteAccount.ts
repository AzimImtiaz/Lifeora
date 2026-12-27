import type { SupabaseClient } from '@supabase/supabase-js'
import { check, type Answer } from '../lib/database'
import { UserError } from '../lib/useRemote'
import { authMessage } from './messages'

/** Deletes the signed-in account. The server asks for a password typed in the last minutes, so an open tab is not enough. */
export async function deleteAccount(client: SupabaseClient, email: string, password: string) {
  const { error } = await client.auth.signInWithPassword({ email, password })
  if (error) throw new UserError(error.code === 'invalid_credentials' ? 'The password is incorrect.' : authMessage(error))
  const ask = async <T>(name: string) => {
    const answer = (await client.rpc(name)) as Answer<T>
    if (answer.error?.code === 'PGRST202') throw new UserError('Deleting accounts is not set up in this LIFEORA database yet. Its owner needs to apply the latest migration.')
    return check(answer)
  }
  // Files first: once the account is gone, nobody could delete them any more.
  let before = Infinity
  for (;;) {
    const files = await ask<{ path: string }[]>('my_files')
    if (!files.length) break
    if (files.length >= before) throw new UserError('Your files could not be deleted, so nothing else was deleted either. Try again in a moment.')
    before = files.length === 1000 ? Infinity : files.length
    const { error: failed } = await client.storage.from('attachments').remove(files.map((file) => file.path))
    if (failed) throw new UserError('Your files could not all be deleted, so the account is still there. Try again in a moment.')
  }
  await ask('delete_my_account')
  await client.auth.signOut({ scope: 'local' })
}
