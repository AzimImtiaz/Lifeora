import { CloudOff } from 'lucide-react'
import { Link, useLocation } from 'react-router'
import { useAuth } from '../auth/context'
import { useOffline } from '../offline/offline'
import { useOnline, useSendWaiting, useWaiting } from './useWaiting'

/**
 * At the top of every page when something needs the person. With a copy on this device a lost connection changes nothing,
 * so it is not mentioned; the page "Without a connection" says what still waits.
 */
export function WaitingBar() {
  const signedIn = useAuth().status === 'signedIn'
  const waiting = useWaiting()
  const online = useOnline()
  const here = useLocation().pathname === '/waiting'
  const { wanted, local, problems } = useOffline()
  useSendWaiting(waiting)
  if (!signedIn || here) return null
  if (problems.length)
    return (
      <p className="waiting-bar" role="status">
        <CloudOff aria-hidden="true" />
        <span>{problems.length === 1 ? '1 change needs your decision.' : `${problems.length} changes need your decision.`}</span>
        <Link to="/waiting">Decide</Link>
      </p>
    )
  const refused = waiting.filter((item) => item.problem).length
  if (!refused && (wanted || local || (online && !waiting.length))) return null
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
