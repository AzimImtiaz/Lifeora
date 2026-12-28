import type { SupabaseClient } from '@supabase/supabase-js'
import { Fragment, type ReactNode } from 'react'
import { Link, Navigate, useLocation } from 'react-router'
import { useAuth } from '../auth/context'
import { useClassicData } from '../data/useClassicData'
import { MODULES, type Module } from '../modules'
import { ModulePage } from '../pages/ModulePage'
import { Loading } from './RemoteView'

/** Entries saved in the classic app, which stay readable with or without an account. */
export function ClassicEntries({ id }: { id: Module['id'] }) {
  const module = MODULES.find((item) => item.id === id)
  return module && <ModulePage key={id} module={module} />
}

/** Points to classic entries, when there are any. */
export function ClassicNote({ id }: { id: Module['id'] }) {
  const classic = useClassicData()
  if (classic.status !== 'ready' || !MODULES.find((item) => item.id === id)?.records(classic.data).length) return null
  return (
    <p className="after-list">
      Entries from the classic app are kept separately. <Link to={`/${id}/classic`}>View them</Link>
    </p>
  )
}

/** The full module for signed-in users. Visitors get the classic list, and a sign-in page for the rest. */
export function AccountModule({ id, invitation, children }: { id: Module['id']; invitation: string; children: (client: SupabaseClient) => ReactNode }) {
  const auth = useAuth()
  const { pathname, search } = useLocation()
  if (auth.status === 'signedIn') return <Fragment key={auth.user.id}>{children(auth.client)}</Fragment>
  if (auth.status === 'loading') return <Loading />
  if (pathname.replace(/\/$/, '') !== `/${id}`) return <Navigate to="/login" replace state={{ from: pathname + search }} />
  return (
    <>
      <ClassicEntries id={id} />
      {auth.status === 'signedOut' && (
        <p className="after-list">
          <Link to="/login" state={{ from: `/${id}` }}>
            Sign in
          </Link>{' '}
          {invitation}
        </p>
      )}
    </>
  )
}
