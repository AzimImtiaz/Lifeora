import { Navigate } from 'react-router'
import { useAuth } from '../auth/context'
import { Loading } from '../components/RemoteView'
import { AccountDashboard } from '../dashboard/AccountDashboard'

/** All modules of the account. */
export function Dashboard() {
  const auth = useAuth()
  if (auth.status === 'signedIn') return <AccountDashboard key={auth.user.id} client={auth.client} userId={auth.user.id} />
  if (auth.status === 'loading') return <Loading />
  return <Navigate to="/login" replace state={{ from: '/' }} />
}
