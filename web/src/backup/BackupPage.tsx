import { Cloud, Download, FolderOpen } from 'lucide-react'
import { useCallback, useMemo, useState, useSyncExternalStore } from 'react'
import { useAuth } from '../auth/context'
import { Field, Form } from '../components/form'
import { ConfirmButton } from '../components/Modal'
import { RemoteView } from '../components/RemoteView'
import { BackLink, Card, Failure, Figures, PageHeader } from '../components/ui'
import { formatDate, formatNumber, localDay, localTime } from '../lib/format'
import { attempt, useRemote } from '../lib/useRemote'
import { useAction } from '../lib/useAction'
import { createBackupApi, type BackupApi, type Made } from './api'
import { saveToDevice } from './device'
import { createDrive, watchDrive, type Drive, type DriveFile } from './drive'
import { EXTENSION, inspect, type Locked } from './format'
import { RestoreDialog } from './RestoreDialog'
import { fileName, formatSize, useStayOnPage } from './shared'

const MIN_PASSWORD = 10

/** The address requires sign-in, so there is always an account here. */
export function BackupPage() {
  const auth = useAuth()
  return auth.status === 'signedIn' ? <Backups key={auth.user.id} client={auth.client} userId={auth.user.id} /> : null
}

function Backups({ client, userId }: { client: Parameters<typeof createBackupApi>[0]; userId: string }) {
  const api = useMemo(() => createBackupApi(client, userId), [client, userId])
  const [made, setMade] = useState<Made>()
  const [restoring, setRestoring] = useState<{ locked: Locked; name: string }>()
  const googleId = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim()
  const drive = useMemo(() => (googleId ? createDrive(googleId, userId) : null), [googleId, userId])
  /** Every destination hands its file to the same check and the same dialog. */
  const open = async (blob: Blob, name: string) => setRestoring({ locked: await inspect(blob), name })
  return (
    <>
      <BackLink to="/settings">Settings</BackLink>
      <PageHeader title="Backup and restore" summary="Keep an encrypted copy of your account on this device, in Google Drive, or both." />
      <div className="settings backup">
        <CreateCard api={api} made={made} setMade={setMade} />
        <DeviceCard made={made} open={open} />
        <Card title="Google Drive">{drive ? <DrivePlace drive={drive} userId={userId} made={made} open={open} /> : <p className="muted">Google Drive is not set up in this copy of LIFEORA. Backups on your device work without it.</p>}</Card>
      </div>
      {restoring && <RestoreDialog api={api} {...restoring} onClose={() => setRestoring(undefined)} />}
    </>
  )
}

function CreateCard({ api, made, setMade }: { api: BackupApi; made?: Made; setMade: (made?: Made) => void }) {
  const [step, setStep] = useState('')
  useStayOnPage(step !== '')
  if (made)
    return (
      <Card title="Your backup is ready">
        <Figures figures={[['Entries', formatNumber(made.entries)], ['Files', formatNumber(made.files)], ['Size', formatSize(made.blob.size)]]} />
        <p role="status">It is encrypted and was opened once as a test. Now save it below, on this device or in Google Drive. It is lost when you leave this page.</p>
        {made.missing > 0 && <p className="notice">{made.missing} files are not in it, because they were already gone from your account.</p>}
        <button className="button spaced" type="button" onClick={() => setMade(undefined)}>
          Make another one
        </button>
      </Card>
    )
  return (
    <Card title="Make a backup">
      <p className="muted">It holds all entries of your account, your files and photos, your settings and your look. Entries of the classic app are not in it; they have their own download in Settings.</p>
      <Form
        submitLabel="Make backup"
        validate={({ password = '', again }) => ({
          password: password.length < MIN_PASSWORD ? `Use at least ${MIN_PASSWORD} characters.` : undefined,
          again: password.length >= MIN_PASSWORD && password !== again ? 'The two passwords are different.' : undefined,
        })}
        onSubmit={({ password = '' }) =>
          attempt(async () => {
            try {
              setMade(await api.create(password, setStep))
            } finally {
              setStep('')
            }
          })
        }
      >
        {(errors) => (
          <>
            <Field label="Password for this backup" name="password" type="password" autoComplete="new-password" error={errors.password} hint="Different from your account password. Without it nobody can open the backup, and LIFEORA cannot recover it." />
            <Field label="Repeat the password" name="again" type="password" autoComplete="new-password" error={errors.again} />
          </>
        )}
      </Form>
      {step && (
        <p className="muted spaced" role="status">
          {step}
        </p>
      )}
    </Card>
  )
}

interface PlaceProps {
  made?: Made
  open: (blob: Blob, name: string) => Promise<void>
}

const SAVED = { saved: 'Saved.', started: `Your browser is saving the file. Check that it is there, usually in Downloads.`, cancelled: '' }

function DeviceCard({ made, open }: PlaceProps) {
  const { busy, failure, run } = useAction()
  const [notice, setNotice] = useState('')
  const save = async (backup: Made) => {
    setNotice('')
    await run(async () => setNotice(SAVED[await saveToDevice(fileName(backup.created), backup.blob)]))
  }
  return (
    <Card title="This device">
      <p className="muted">Save the backup as a file on this phone or computer. A browser cannot do this in the background or on a schedule, so make a new one from time to time and keep a copy somewhere else too.</p>
      <div className="actions spaced">
        <button className="button primary" type="button" disabled={!made || busy} onClick={() => made && void save(made)}>
          <Download aria-hidden="true" />
          Save to this device
        </button>
        <label className="button file">
          <FolderOpen aria-hidden="true" />
          Restore from a file
          <input
            className="sr-only"
            type="file"
            disabled={busy}
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              setNotice('')
              if (file) void run(() => open(file, file.name))
            }}
          />
        </label>
      </div>
      {!made && <p className="muted">Make a backup first, then save it here.</p>}
      <p className="muted">Backup files end in {EXTENSION}.</p>
      <Failure>{failure}</Failure>
      {notice && <p role="status">{notice}</p>}
    </Card>
  )
}

function DrivePlace({ drive, userId, made, open }: PlaceProps & { drive: Drive; userId: string }) {
  const connected = useSyncExternalStore(watchDrive, drive.connected)
  const { busy, failure, run } = useAction()
  return (
    <>
      <p className="muted">LIFEORA can see only the backups it made itself, not your other files. This is separate from how you sign in, and the connection ends when you close or reload the page.</p>
      {connected ? (
        <DriveFiles drive={drive} userId={userId} made={made} open={open} />
      ) : (
        <button className="button spaced" type="button" disabled={busy} onClick={() => run(drive.connect)}>
          <Cloud aria-hidden="true" />
          Connect Google Drive
        </button>
      )}
      <Failure>{failure}</Failure>
    </>
  )
}

function DriveFiles({ drive, userId, made, open }: PlaceProps & { drive: Drive; userId: string }) {
  const files = useRemote(useCallback(() => drive.list(), [drive]))
  const { busy, failure, run } = useAction()
  const [uploaded, setUploaded] = useState<Made>()
  const [step, setStep] = useState('')
  useStayOnPage(step !== '')
  const during = (text: string, work: () => Promise<void>) =>
    run(async () => {
      setStep(text)
      try {
        await work()
      } finally {
        setStep('')
      }
    })
  const row = (file: DriveFile) => (
    <li key={file.id}>
      <div>
        <strong>
          {formatDate(localDay(file.created))}, {localTime(file.created)}
        </strong>
        <span>
          {formatSize(file.size)}
          {file.account !== userId && ', from another LIFEORA account'}
        </span>
      </div>
      <div className="actions">
        {file.account === userId && (
          <button className="button" type="button" disabled={busy} aria-label={`Restore ${file.name}`} onClick={() => during('Downloading from Google Drive', async () => open(await drive.download(file.id), file.name))}>
            Restore
          </button>
        )}
        <ConfirmButton
          className="small-button"
          label="Delete"
          ariaLabel={`Delete ${file.name}`}
          title="Move to trash"
          message={`${file.name} goes to the trash of your Google Drive. Google deletes it for good after 30 days. Your LIFEORA entries and backups on your devices stay.`}
          onConfirm={async () => {
            await drive.trash(file.id)
            files.reload()
          }}
        />
      </div>
    </li>
  )
  return (
    <>
      <div className="actions spaced">
        <button
          className="button primary"
          type="button"
          disabled={!made || busy || uploaded === made}
          onClick={() =>
            made &&
            during('Uploading to Google Drive', async () => {
              await drive.upload(fileName(made.created), made.blob)
              setUploaded(made)
              files.reload()
            })
          }
        >
          <Cloud aria-hidden="true" />
          Save to Google Drive
        </button>
        <button className="button" type="button" disabled={busy} onClick={() => run(drive.disconnect)}>
          Disconnect
        </button>
      </div>
      {!made && <p className="muted">Make a backup first, then save it here.</p>}
      {step && <p role="status">{step}</p>}
      {made && uploaded === made && <p role="status">Saved in your Google Drive.</p>}
      <Failure>{failure}</Failure>
      <RemoteView remote={files}>{(found) => (found.length ? <ul className="records spaced">{found.map(row)}</ul> : <p className="muted spaced">There are no backups in this Google Drive yet.</p>)}</RemoteView>
    </>
  )
}
