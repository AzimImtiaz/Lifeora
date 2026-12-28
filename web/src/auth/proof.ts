import type { SupabaseClient } from '@supabase/supabase-js'
import { check, type Answer } from '../lib/database'
import { UserError } from '../lib/useRemote'
import { authMessage } from './messages'

/** The server wants a password typed in the last minutes before it deletes much, so an open tab is not enough. */
export async function provePassword(client: SupabaseClient, email: string, password: string) {
  const { error } = await client.auth.signInWithPassword({ email, password })
  if (error) throw new UserError(error.code === 'invalid_credentials' ? 'The password is incorrect.' : authMessage(error))
}

export async function callServer<T>(client: SupabaseClient, name: string, missing: string): Promise<T> {
  const answer = (await client.rpc(name)) as Answer<T>
  if (answer.error?.code === 'PGRST202') throw new UserError(missing)
  return check(answer)
}

/** Removes every file of the person who is signed in. `failure` says what that means for the rest. */
export async function removeFiles(client: SupabaseClient, missing: string, failure: string) {
  let before = Infinity
  for (;;) {
    const files = await callServer<{ path: string }[]>(client, 'my_files', missing)
    if (!files.length) return
    if (files.length >= before) throw new UserError(failure)
    before = files.length === 1000 ? Infinity : files.length
    const { error } = await client.storage.from('attachments').remove(files.map((file) => file.path))
    if (error) throw new UserError(failure)
  }
}
