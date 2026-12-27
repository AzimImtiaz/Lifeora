import type { SupabaseClient } from '@supabase/supabase-js'
import { useCallback, useMemo } from 'react'
import { Outlet, useOutletContext } from 'react-router'
import { useAuth } from '../auth/context'
import { AccountModule, ClassicNote } from '../components/AccountModule'
import { RemoteView } from '../components/RemoteView'
import { Tabs } from '../components/Tabs'
import { PageHeader } from '../components/ui'
import { useRemote } from '../lib/useRemote'
import { createFitnessApi, type FitnessApi } from './api'
import type { FitnessData } from './shared'

const TABS = [
  { to: '/fitness', label: 'Overview' },
  { to: '/fitness/workouts', label: 'Workouts' },
  { to: '/fitness/plans', label: 'Plans' },
  { to: '/fitness/exercises', label: 'Exercises' },
  { to: '/fitness/body', label: 'Body' },
  { to: '/fitness/goals', label: 'Goals' },
  { to: '/fitness/reports', label: 'Reports' },
]

export function FitnessLayout() {
  const auth = useAuth()
  return (
    <AccountModule id="fitness" invitation="to plan workouts and record sets, measurements and goals here.">
      {(client) => <Fitness client={client} userId={auth.status === 'signedIn' ? auth.user.id : ''} />}
    </AccountModule>
  )
}

interface FitnessContext {
  api: FitnessApi
  userId: string
  data: FitnessData
  /** Call after every change. */
  refresh: () => void
  /** Newer data is loading, so a new entry may not be here yet. */
  pending: boolean
}
export const useFitness = () => useOutletContext<FitnessContext>()

function Fitness({ client, userId }: { client: SupabaseClient; userId: string }) {
  const api = useMemo(() => createFitnessApi(client, userId), [client, userId])
  const remote = useRemote(
    useCallback(async (): Promise<FitnessData> => {
      const [exercises, plans, workouts, history, measurements, goals, weekStartsOn] = await Promise.all([api.exercises(), api.plans(), api.workouts(), api.history(), api.measurements(), api.goals(), api.weekStartsOn()])
      return { exercises, plans, workouts, history, measurements, goals, weekStartsOn }
    }, [api]),
  )
  return (
    <>
      <PageHeader title="Fitness" summary="Workouts, body progress and goals." />
      <Tabs label="Fitness" tabs={TABS} />
      <RemoteView remote={remote}>{(data) => <Outlet context={{ api, userId, data, refresh: remote.reload, pending: remote.pending ?? false } satisfies FitnessContext} />}</RemoteView>
      <ClassicNote id="fitness" />
    </>
  )
}
