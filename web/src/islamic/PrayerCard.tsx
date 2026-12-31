import type { SupabaseClient } from '@supabase/supabase-js'
import { useCallback, useMemo } from 'react'
import { Link } from 'react-router'
import { FoldCard } from '../components/Phone'
import { RemoteView } from '../components/RemoteView'
import { useRemote } from '../lib/useRemote'
import { createIslamicApi } from './api'
import { PrayerList } from './PrayerList'
import { nameOf } from './shared'
import { clock } from './times'
import { usePrayerTimes } from './usePrayerTimes'

/** The five prayers on the dashboard, to be marked right there. */
export function PrayerCard({ client, userId, fold }: { client: SupabaseClient; userId: string; fold: boolean }) {
  const api = useMemo(() => createIslamicApi(client, userId), [client, userId])
  const { times, moment, day, today } = usePrayerTimes()
  const remote = useRemote(useCallback(() => api.prayers(day, day), [api, day]))
  return (
    <FoldCard when={fold} title={day === today ? 'Prayers' : 'Prayers of last night'} hint={moment ? `${nameOf(moment.next.prayer, today)} at ${clock(moment.next.at)}` : undefined} aside={<Link to="/islamic">View prayers</Link>}>
      <RemoteView remote={remote}>{(rows) => <PrayerList key={day} api={api} day={day} rows={rows} times={day === today ? times : null} current={moment?.current?.prayer} onChange={remote.reload} />}</RemoteView>
    </FoldCard>
  )
}
