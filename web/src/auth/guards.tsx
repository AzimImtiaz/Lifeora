import type { ReactNode } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router'
import { Logo, Wordmark } from '../components/Logo'
import { Loading } from '../components/RemoteView'
import { PageHeader } from '../components/ui'
import { TAGLINE } from '../lib/brand'
import { useAuth } from './context'

export function Panel({ title, summary, children }: { title: string; summary: string; children?: ReactNode }) {
  return (
    <div className="auth">
      <div className="welcome">
        <Logo />
        <div>
          <Wordmark />
          <p>{TAGLINE}</p>
        </div>
      </div>
      <PageHeader title={title} summary={summary} />
      {children}
    </div>
  )
}

/** Wraps every account page, so none of them can appear half-working. */
export function AccountsReady() {
  const { status } = useAuth()
  if (status === 'unavailable') return <Panel title="Accounts are not available" summary="This copy of LIFEORA has no account service set up. Your entries stay on this device." />
  if (status === 'loading') return <Loading />
  return <Outlet />
}

export function RequireSignIn() {
  const { pathname, search } = useLocation()
  return useAuth().status === 'signedIn' ? <Outlet /> : <Navigate to="/login" replace state={{ from: pathname + search }} />
}

export function RequireSignedOut() {
  const from: unknown = useLocation().state?.from
  return useAuth().status === 'signedIn' ? <Navigate to={typeof from === 'string' ? from : '/account'} replace /> : <Outlet />
}
