import { useState } from 'react'
import { Field, Form } from '../components/form'
import { Modal } from '../components/Modal'
import { Failure, Figures } from '../components/ui'
import { formatDate, formatNumber, localDay, localTime } from '../lib/format'
import { attempt } from '../lib/useRemote'
import { useAction } from '../lib/useAction'
import type { BackupApi, Opened } from './api'
import type { Locked } from './format'
import { formatSize, useStayOnPage } from './shared'
import { AREAS } from './tables'

const entries = (count: number) => `${formatNumber(count)} ${count === 1 ? 'entry' : 'entries'}`

/** The same steps for a file from the device and one from Google Drive: password, preview, confirmation, result. */
export function RestoreDialog({ api, locked, name, onClose }: { api: BackupApi; locked: Locked; name: string; onClose: () => void }) {
  const [opened, setOpened] = useState<Opened>()
  const [done, setDone] = useState<{ added: number; settings: boolean }>()
  const [step, setStep] = useState('')
  const [working, setWorking] = useState(false)
  useStayOnPage(working)
  const during = async <T,>(work: () => Promise<T>) => {
    setWorking(true)
    try {
      return await work()
    } finally {
      setWorking(false)
      setStep('')
    }
  }
  const created = locked.header.created
  return (
    <Modal title="Restore backup" locked={working} onClose={onClose}>
      <p>
        {name}, {formatSize(locked.blob.size)}. Made on {formatDate(localDay(created))} at {localTime(created)}.
      </p>
      {done ? (
        <div className="form">
          <p role="status">{done.added ? `${entries(done.added)} added. The entries you had are unchanged.` : 'No entries had to be added.'}{done.settings && ' Your settings now come from the backup.'}</p>
          <button className="button primary" type="button" onClick={onClose}>
            Close
          </button>
        </div>
      ) : opened ? (
        <Preview
          opened={opened}
          restore={(withSettings) =>
            during(async () => {
              const count = await api.restore(opened, withSettings, setStep)
              // The look and the reminders are read again when someone comes back to the page.
              if (withSettings) window.dispatchEvent(new Event('focus'))
              setDone({ added: count, settings: withSettings })
            })
          }
          onClose={onClose}
        />
      ) : (
        <>
          <p className="notice">The file is complete and undamaged. Its password opens it.</p>
          <Form submitLabel="Show what is inside" validate={({ password }) => ({ password: password ? undefined : 'Enter the password of this backup.' })} onSubmit={({ password = '' }) => attempt(() => during(async () => setOpened(await api.open(locked, password, setStep))))}>
            {(errors) => <Field label="Backup password" name="password" type="password" autoComplete="off" error={errors.password} hint="The one you chose when you made this backup." />}
          </Form>
        </>
      )}
      {step && (
        <p className="muted spaced" role="status">
          {step}
        </p>
      )}
    </Modal>
  )
}

function Preview({ opened: { plan, backup }, restore, onClose }: { opened: Opened; restore: (withSettings: boolean) => Promise<void>; onClose: () => void }) {
  const { busy, failure, run } = useAction()
  const [withSettings, setWithSettings] = useState(false)
  const [sure, setSure] = useState(false)
  const { add, same, changed, leftOut } = plan.total
  const nothing = !add && !withSettings
  return (
    <div className="form">
      {!plan.sameAccount && <p className="notice">This backup was made from another LIFEORA account. Its entries are copied into yours.</p>}
      <Figures figures={[['Will be added', formatNumber(add)], ['Already there', formatNumber(same + changed)], ['Files to add', formatNumber(plan.uploads.length)]]} />
      {plan.areas.length > 0 && (
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Area</th>
                <th scope="col" className="number">
                  To add
                </th>
                <th scope="col" className="number">
                  Kept as is
                </th>
              </tr>
            </thead>
            <tbody>
              {plan.areas.map(([area, counts]) => (
                <tr key={area}>
                  <th scope="row">{AREAS[area]}</th>
                  <td className="number">{formatNumber(counts.add)}</td>
                  <td className="number">{formatNumber(counts.same + counts.changed)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p>Restoring only adds what is missing. It never changes or deletes an entry you have now.</p>
      {changed > 0 && <p className="muted">{entries(changed)} changed since this backup. Your current version stays.</p>}
      {leftOut > 0 && <p className="muted">{entries(leftOut)} cannot be added, because something they need is missing.</p>}
      {backup.missing.length > 0 && <p className="muted">{backup.missing.length} files were already gone when this backup was made.</p>}
      <div className="check-list">
        <label>
          <input type="checkbox" checked={withSettings} disabled={busy} onChange={(event) => setWithSettings(event.target.checked)} />
          Also replace my name, settings, look and saved themes with those in the backup
        </label>
        <label>
          <input type="checkbox" checked={sure} disabled={busy || nothing} onChange={(event) => setSure(event.target.checked)} />
          I have read this and want to restore
        </label>
      </div>
      {nothing && <p role="status">Everything in this backup is already in your account.</p>}
      <Failure>{failure}</Failure>
      <div className="actions">
        <button className="button primary" type="button" disabled={busy || !sure || nothing} onClick={() => run(() => restore(withSettings))}>
          {add ? `Add ${entries(add)}` : 'Restore settings'}
        </button>
        <button className="button" type="button" disabled={busy} onClick={onClose}>
          Cancel
        </button>
      </div>
    </div>
  )
}
