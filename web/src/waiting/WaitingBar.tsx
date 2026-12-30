import { CloudOff } from 'lucide-react'
import { Link, useLocation } from 'react-router'
import { useAuth } from '../auth/context'
import { useOffline } from '../offline/offline'
import { useOnline, useSendWaiting, useWaiting } from './useWaiting'

/** At the top of every page while something waits, or while there is no connection. */
export function WaitingBar() {
  const signedIn = useAuth().status === 'signedIn'
  const waiting = useWaiting()
  const online = useOnline()
  const here = useLocation().pathname === '/waiting'
  const { local, steps, problems, copiedAt } = useOffline()
  useSendWaiting(waiting)
  if (!signedIn || here || (online && !waiting.length && !local && !steps && !problems.length)) return null
  if (problems.length || local || steps) {
    return (
      <p className="waiting-bar" role="status">
        <CloudOff aria-hidden="true" />
        <span>
          {problems.length
            ? `${problems.length === 1 ? '1 change needs' : `${problems.length} changes need`} your decision.`
            : `${local ? 'No connection. You are using this device’s copy.' : ''}${steps ? ` ${steps === 1 ? '1 change is' : `${steps} changes are`} sent later.` : ''}`.trim()}
        </span>
        <Link to="/waiting">{problems.length ? 'Decide' : 'Details'}</Link>
      </p>
    )
  }
  if (copiedAt && !waiting.length) return null
  const refused = waiting.filter((item) => item.problem).length
  const text = refused
    ? `${refused === 1 ? '1 entry was' : `${refused} entries were`} not accepted by the server.`
    : waiting.length
      ? `${waiting.length === 1 ? '1 entry waits' : `${waiting.length} entries wait`} on this device for a connection.`
      : 'You are offline. You can still add tasks, study, money and other entries.'
  return (
    <p className="waiting-bar" role="status">
      <CloudOff aria-hidden="true" />
      <span>{text}</span>
      <Link to="/waiting">{waiting.length ? 'See entries' : 'Add an entry'}</Link>
    </p>
  )
}
