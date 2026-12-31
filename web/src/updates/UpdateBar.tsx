import { Download } from 'lucide-react'
import { isNative } from '../native'
import { DOWNLOAD, saveUpdates } from './check'
import { useUpdateCheck, useUpdates } from './useUpdates'

/** Says on every page that a newer version is ready, until it is installed or put off. */
export function UpdateBar() {
  useUpdateCheck()
  const { on, waiting, later } = useUpdates()
  if (!isNative() || !on || !waiting || later === waiting) return null
  return (
    <div className="alert update" role="status">
      <Download aria-hidden="true" />
      <span>{`LIFEORA ${waiting} is ready.`}</span>
      <a href={DOWNLOAD} target="_blank" rel="noreferrer">
        Download
      </a>
      <button className="small-button" type="button" onClick={() => saveUpdates({ later: waiting })}>
        Later
      </button>
    </div>
  )
}
