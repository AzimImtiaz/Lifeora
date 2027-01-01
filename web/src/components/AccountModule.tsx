import type { SupabaseClient } from '@supabase/supabase-js'
import { Fragment, type ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'
import { useAuth } from '../auth/context'
import { Loading } from './RemoteView'

/** A module for signed-in people. Everybody else is asked to sign in, and comes back here afterwards. */
export function AccountModule({ children }: { children: (client: SupabaseClient) => ReactNode }) {
  const auth = useAuth()
  const { pathname, search } = useLocation()
  if (auth.status === 'signedIn') return <Fragment key={auth.user.id}>{children(auth.client)}</Fragment>
  if (auth.status === 'loading') return <Loading />
  return <Navigate to="/login" replace state={{ from: pathname + search }} />
}
