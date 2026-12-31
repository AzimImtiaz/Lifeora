import { Download, RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { Card } from '../components/ui'
import { formatDate, localDay } from '../lib/format'
import { isNative } from '../native'
import { DOWNLOAD, RELEASE_PAGE, VERSION, checkForUpdate, saveUpdates } from './check'
import { useUpdates } from './useUpdates'

export function UpdateCard() {
  const { on, waiting, checked } = useUpdates()
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle')
  const native = isNative()
  const check = async () => {
    setState('busy')
    try {
      await checkForUpdate()
      setState('idle')
    } catch {
      setState('failed')
    }
  }
  const text = state === 'busy' ? 'Checking.' : state === 'failed' ? 'Could not check for updates. Check your connection and try again later.' : waiting ? `LIFEORA ${waiting} is ready.` : checked ? `You have the newest version. Checked on ${formatDate(localDay(new Date(checked).toISOString()))}.` : 'Not checked yet.'
  return (
    <Card title="App updates">
      <p>{`Version ${VERSION}`}</p>
      {native ? (
        <>
          <p className="muted" role="status">
            {text}
          </p>
          <div className="actions spaced">
            {waiting && (
              <a className="button primary" href={DOWNLOAD} target="_blank" rel="noreferrer">
                <Download aria-hidden="true" />
                {`Download ${waiting}`}
              </a>
            )}
            <button className="button" type="button" disabled={state === 'busy'} onClick={() => void check()}>
              <RefreshCw aria-hidden="true" />
              Check for updates
            </button>
          </div>
          {waiting && (
            <p className="muted spaced">
              Open the downloaded file and tap Update. Your entries stay. <a href={RELEASE_PAGE} target="_blank" rel="noreferrer">What is new</a>
            </p>
          )}
          <label className="check-line after">
            <input type="checkbox" checked={on} onChange={(event) => saveUpdates({ on: event.target.checked })} />
            Tell me about new versions
          </label>
          <p className="muted">LIFEORA looks once a day, when you open it.</p>
        </>
      ) : (
        <p className="muted">The website always shows the newest version.</p>
      )}
    </Card>
  )
}
