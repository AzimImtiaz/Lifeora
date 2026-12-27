import type { SupabaseClient } from '@supabase/supabase-js'
import { useCallback, useMemo } from 'react'
import { Outlet, useOutletContext } from 'react-router'
import { useAuth } from '../auth/context'
import { AccountModule, ClassicNote } from '../components/AccountModule'
import { RemoteView } from '../components/RemoteView'
import { Tabs } from '../components/Tabs'
import { PageHeader } from '../components/ui'
import { useRemote } from '../lib/useRemote'
import { createFoodApi, type Food, type FoodApi, type Targets } from './api'

const TABS = [
  { to: '/food', label: 'Diary' },
  { to: '/food/planner', label: 'Planner' },
  { to: '/food/plans', label: 'Meal plans' },
  { to: '/food/foods', label: 'My foods' },
  { to: '/food/water', label: 'Water' },
  { to: '/food/goals', label: 'Goals' },
  { to: '/food/history', label: 'History' },
  { to: '/food/reports', label: 'Reports' },
]

export function FoodLayout() {
  const auth = useAuth()
  return (
    <AccountModule id="food" invitation="to keep a food diary, plan meals and track water here.">
      {(client) => <Food client={client} userId={auth.status === 'signedIn' ? auth.user.id : ''} />}
    </AccountModule>
  )
}

interface FoodData {
  foods: Food[]
  targets: Targets
  weekStartsOn: number
  waterSizes: number[]
}
interface FoodContext {
  api: FoodApi
  data: FoodData
  /** Call after changing foods, targets or water sizes. */
  refresh: () => void
}
export const useFood = () => useOutletContext<FoodContext>()

function Food({ client, userId }: { client: SupabaseClient; userId: string }) {
  const api = useMemo(() => createFoodApi(client, userId), [client, userId])
  const remote = useRemote(
    useCallback(async (): Promise<FoodData> => {
      const [foods, targets, profile] = await Promise.all([api.foods(), api.targets(), api.profile()])
      return { foods, targets, weekStartsOn: profile.week_starts_on, waterSizes: profile.water_sizes_ml }
    }, [api]),
  )
  return (
    <>
      <PageHeader title="Food" summary="Meals, nutrition and water." />
      <Tabs label="Food" tabs={TABS} />
      <RemoteView remote={remote}>{(data) => <Outlet context={{ api, data, refresh: remote.reload } satisfies FoodContext} />}</RemoteView>
      <ClassicNote id="food" />
    </>
  )
}
