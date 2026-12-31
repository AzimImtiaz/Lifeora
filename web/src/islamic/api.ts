import type { SupabaseClient } from '@supabase/supabase-js'
import { all, check } from '../lib/database'
import { loadProfile } from '../lib/profile'
import type { Fard, FastKind, How, Prayer, PrayerRow } from './shared'

export interface Count {
  counted_on: string
  dhikr: string
  amount: number
}
export interface Amal {
  id: string
  name: string
  position: number
}
export interface AmalLog {
  amal_id: string
  done_on: string
}
/** What was read after one prayer. */
export interface PrayerAmalRow {
  done_on: string
  prayer: Fard
  done: string[]
}
export interface ReadingInput {
  read_on: string
  pages: number
  surah: number | null
  ayah: number | null
}
export interface Reading extends ReadingInput {
  id: string
}
export interface Fast {
  fasted_on: string
  kind: FastKind
}

/** All reads and writes of the Islamic section. The database limits every one of them to the signed-in user. */
export function createIslamicApi(client: SupabaseClient, userId: string) {
  const table = (name: string) => client.from(name)
  const between = <T>(name: string, columns: string, column: string, from: string, to: string) =>
    all<T>((first, last) => table(name).select(columns).gte(column, from).lte(column, to).order(column).order('id').range(first, last))
  const done = async (work: PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }>, duplicate?: string) => void check(await work, duplicate)
  return {
    weekStartsOn: async () => (await loadProfile(client, userId)).week_starts_on,

    prayers: (from: string, to: string) => between<PrayerRow>('prayers', 'id, prayed_on, prayer, how', 'prayed_on', from, to),
    firstPrayer: async () => (check(await table('prayers').select('prayed_on').order('prayed_on').limit(1)) as { prayed_on: string }[])[0]?.prayed_on ?? null,
    /** null takes the mark away. */
    mark: (prayed_on: string, prayer: Prayer, how: How | null) =>
      done(how ? table('prayers').upsert({ prayed_on, prayer, how }, { onConflict: 'user_id,prayed_on,prayer' }) : table('prayers').delete().eq('prayed_on', prayed_on).eq('prayer', prayer)),

    counts: (from: string, to: string) => between<Count>('tasbih_counts', 'counted_on, dhikr, amount', 'counted_on', from, to),
    /** Saves the total of the day, so sending it twice changes nothing. */
    setCount: (counted_on: string, dhikr: string, amount: number) =>
      done(amount > 0 ? table('tasbih_counts').upsert({ counted_on, dhikr, amount }, { onConflict: 'user_id,counted_on,dhikr' }) : table('tasbih_counts').delete().eq('counted_on', counted_on).eq('dhikr', dhikr)),

    amal: async () => check(await table('amal').select('id, name, position').order('position').order('created_at').order('id')) as Amal[],
    addAmal: (names: string[], position: number) => done(table('amal').insert(names.map((name, index) => ({ name, position: position + index }))), 'This is already on your list.'),
    removeAmal: (id: string) => done(table('amal').delete().eq('id', id)),
    amalLogs: (from: string, to: string) => between<AmalLog>('amal_logs', 'amal_id, done_on', 'done_on', from, to),
    tickAmal: (amal_id: string, done_on: string, on: boolean) =>
      done(on ? table('amal_logs').upsert({ amal_id, done_on }, { onConflict: 'user_id,amal_id,done_on' }) : table('amal_logs').delete().eq('amal_id', amal_id).eq('done_on', done_on)),

    prayerAmal: (from: string, to: string) => between<PrayerAmalRow>('prayer_amal', 'done_on, prayer, done', 'done_on', from, to),
    /** Saves the whole list of one prayer, so sending it twice changes nothing. */
    setPrayerAmal: (done_on: string, prayer: Fard, items: string[]) =>
      done(items.length ? table('prayer_amal').upsert({ done_on, prayer, done: items }, { onConflict: 'user_id,done_on,prayer' }) : table('prayer_amal').delete().eq('done_on', done_on).eq('prayer', prayer)),

    readings: (from: string, to: string) => between<Reading>('quran_readings', 'id, read_on, pages, surah, ayah', 'read_on', from, to),
    /** Where the reading last stopped. */
    lastStop: async () =>
      (check(await table('quran_readings').select('id, read_on, pages, surah, ayah').gte('surah', 1).order('read_on', { ascending: false }).order('created_at', { ascending: false }).limit(1)) as Reading[])[0] ?? null,
    addReading: (input: ReadingInput) => done(table('quran_readings').insert(input)),
    removeReading: (id: string) => done(table('quran_readings').delete().eq('id', id)),

    fasts: (from: string, to: string) => between<Fast>('fasts', 'fasted_on, kind', 'fasted_on', from, to),
    setFast: (fasted_on: string, kind: FastKind | null) => done(kind ? table('fasts').upsert({ fasted_on, kind }, { onConflict: 'user_id,fasted_on' }) : table('fasts').delete().eq('fasted_on', fasted_on)),
  }
}
export type IslamicApi = ReturnType<typeof createIslamicApi>
