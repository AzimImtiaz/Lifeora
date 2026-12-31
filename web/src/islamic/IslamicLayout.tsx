import type { SupabaseClient } from '@supabase/supabase-js'
import { useMemo } from 'react'
import { Outlet, useOutletContext } from 'react-router'
import { useAuth } from '../auth/context'
import { Tabs } from '../components/Tabs'
import { PageHeader } from '../components/ui'
import { createIslamicApi, type IslamicApi } from './api'

const TABS = [
  { to: '/islamic', label: 'Prayers' },
  { to: '/islamic/tasbih', label: 'Tasbih' },
  { to: '/islamic/duas', label: 'Duas' },
  { to: '/islamic/amal', label: 'Daily amal' },
  { to: '/islamic/report', label: 'Report' },
]

export function IslamicLayout() {
  const auth = useAuth()
  return auth.status === 'signedIn' ? <Islamic key={auth.user.id} client={auth.client} userId={auth.user.id} /> : null
}

function Islamic({ client, userId }: { client: SupabaseClient; userId: string }) {
  const api = useMemo(() => createIslamicApi(client, userId), [client, userId])
  return (
    <>
      <PageHeader title="Islamic" summary="Prayers, duas, tasbih and daily amal." />
      <Tabs label="Islamic" tabs={TABS} />
      <Outlet context={{ api, userId } satisfies IslamicContext} />
    </>
  )
}

interface IslamicContext {
  api: IslamicApi
  userId: string
}
export const useIslamic = () => useOutletContext<IslamicContext>()
