import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { Link, useInRouterContext } from 'react-router'
import { useOffline } from '../offline/offline'
import type { Remote } from '../lib/useRemote'

/** After this, waiting is explained. It changes nothing about the request itself. */
const SLOW = 6000

function watchConnection(onChange: () => void) {
  window.addEventListener('online', onChange)
  window.addEventListener('offline', onChange)
  return () => {
    window.removeEventListener('online', onChange)
    window.removeEventListener('offline', onChange)
  }
}

/** Grey shapes where the entries will be. They never stand for real figures. */
export function Loading({ label = 'Loading' }: { label?: string }) {
  const [slow, setSlow] = useState(false)
  const online = useSyncExternalStore(watchConnection, () => navigator.onLine)
  const { copiedAt } = useOffline()
  const note = !online && !copiedAt ? 'You are offline. This loads when you are connected again.' : slow ? 'Still loading. Your connection seems slow.' : undefined
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW)
    return () => clearTimeout(timer)
  }, [])
  return (
    <div className="loading" role="status">
      <span className={note ? 'muted' : 'sr-only'}>{note ?? label}</span>
      <span className="bone" aria-hidden="true" />
      <span className="bone" aria-hidden="true" />
      <span className="bone" aria-hidden="true" />
    </div>
  )
}

const savedText = (at: number) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(at)

/** Shows loading and error states, so each page only describes its loaded state. */
export function RemoteView<T>({ remote, children }: { remote: Remote<T>; children: (data: T) => ReactNode }) {
  const canLink = useInRouterContext()
  const failure = remote.error && (
    <div className="load-error" role="alert">
      <p>
        {remote.error}
        {remote.savedAt !== undefined && ` What you see is from ${savedText(remote.savedAt)}.`}
      </p>
      <button className="button" type="button" onClick={remote.reload}>
        Try again
      </button>
      {canLink && remote.data === undefined && remote.error.includes('could not reach the server') && <Link to="/waiting">Add an entry without a connection</Link>}
    </div>
  )
  if (remote.data === undefined) return failure || <Loading />
  return (
    <>
      {failure}
      {children(remote.data)}
    </>
  )
}
