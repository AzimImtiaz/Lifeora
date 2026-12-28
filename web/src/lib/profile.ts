import type { SupabaseClient } from '@supabase/supabase-js'
import { check } from './database'

/** The row of settings that several parts of the app need when it starts. */
export interface ProfileRow {
  week_starts_on: number
  currency: string
  remind_days_before: number
  remind_overdue: boolean
  appearance?: object
  saved_themes?: unknown
}
const COLUMNS = 'week_starts_on, currency, remind_days_before, remind_overdue, appearance, saved_themes'
const asking = new WeakMap<SupabaseClient, Map<string, Promise<ProfileRow>>>()

/** Parts of the app that ask at the same moment share one request. A later question is asked anew. */
export function loadProfile(client: SupabaseClient, userId: string): Promise<ProfileRow> {
  const own = asking.get(client) ?? new Map<string, Promise<ProfileRow>>()
  asking.set(client, own)
  const known = own.get(userId)
  if (known) return known
  const answer = (async () => check(await client.from('profiles').select(COLUMNS).eq('user_id', userId).single()) as ProfileRow)()
  own.set(userId, answer)
  const forget = () => own.delete(userId)
  answer.then(forget, forget)
  return answer
}
