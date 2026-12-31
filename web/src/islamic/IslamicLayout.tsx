import type { SupabaseClient } from '@supabase/supabase-js'
import { useEffect, useMemo } from 'react'
import { Outlet, useOutletContext } from 'react-router'
import { useAuth } from '../auth/context'
import { Tabs } from '../components/Tabs'
import { PageHeader } from '../components/ui'
import { createIslamicApi, type IslamicApi } from './api'
import { sendKept } from './tasbih'

const TABS = [
  { to: '/islamic', label: 'Prayers' },
  { to: '/islamic/amal', label: 'Amal and duas' },
  { to: '/islamic/report', label: 'Report' },
]

export function IslamicLayout() {
  const auth = useAuth()
  return auth.status === 'signedIn' ? <Islamic key={auth.user.id} client={auth.client} userId={auth.user.id} /> : null
}

function Islamic({ client, userId }: { client: SupabaseClient; userId: string }) {
  const api = useMemo(() => createIslamicApi(client, userId), [client, userId])
  // Version 1.8 and 1.9 counted tasbih. What they could not send yet is sent now, or stays for the next visit.
  useEffect(() => void sendKept(userId, api.setCount).catch(() => undefined), [api, userId])
  return (
    <>
      <PageHeader title="Islamic" summary="Prayers, daily amal and duas." />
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
