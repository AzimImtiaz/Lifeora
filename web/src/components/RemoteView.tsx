import type { ReactNode } from 'react'
import type { Remote } from '../lib/useRemote'

/** Shows loading and error states, so each page only describes its loaded state. */
export function RemoteView<T>({ remote, children }: { remote: Remote<T>; children: (data: T) => ReactNode }) {
  const failure = remote.error && (
    <div className="load-error" role="alert">
      <p>{remote.error}</p>
      <button className="button" type="button" onClick={remote.reload}>
        Try again
      </button>
    </div>
  )
  if (remote.data === undefined) return failure || <p className="loading" role="status">Loading</p>
  return (
    <>
      {failure}
      {children(remote.data)}
    </>
  )
}
