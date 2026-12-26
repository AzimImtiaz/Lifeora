import type { SupabaseClient } from '@supabase/supabase-js'
import { useMemo } from 'react'
import { Outlet, useOutletContext } from 'react-router'
import { useAuth } from '../auth/context'
import { Tabs } from '../components/Tabs'
import { PageHeader } from '../components/ui'
import { createTuitionApi, type TuitionApi } from './api'

const TABS = [
  { to: '/tuition', label: 'Overview' },
  { to: '/tuition/students', label: 'Students' },
  { to: '/tuition/attendance', label: 'Attendance' },
  { to: '/tuition/fees', label: 'Fees' },
  { to: '/tuition/reports', label: 'Reports' },
]

export function TuitionLayout() {
  const auth = useAuth()
  // Keyed by user, so nothing from one account can linger on screen for the next.
  return auth.status === 'signedIn' ? <Tuition key={auth.user.id} client={auth.client} /> : null
}

function Tuition({ client }: { client: SupabaseClient }) {
  const api = useMemo(() => createTuitionApi(client), [client])
  return (
    <>
      <PageHeader title="Tuition" summary="Students, classes, attendance and fees." />
      <Tabs label="Tuition" tabs={TABS} />
      <Outlet context={api} />
    </>
  )
}

export const useTuition = () => useOutletContext<TuitionApi>()
