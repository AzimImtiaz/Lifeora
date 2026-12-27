import { Archive, Download, Palette } from 'lucide-react'
import { Link } from 'react-router'
import { AiCard } from '../ai/AiCard'
import { useAppearance } from '../appearance/context'
import { useAuth } from '../auth/context'
import { Card, Failure, PageHeader } from '../components/ui'
import { CLASSIC_KEY } from '../data/classic'
import { Wordmark } from '../components/Logo'
import { useClassicData } from '../data/useClassicData'
import { TAGLINE } from '../lib/brand'
import { isNative } from '../native'
import { downloadFile } from '../lib/csv'
import { dateKey } from '../lib/format'
import { readStorage } from '../lib/storage'
import { useAction } from '../lib/useAction'

const THEMES = { dark: 'Dark', light: 'Light', system: 'Match device' }

function downloadBackup() {
  const saved = readStorage(CLASSIC_KEY)
  if (!saved) return
  downloadFile(`lifeora-backup-${dateKey(new Date())}.json`, saved, 'application/json')
}

export function Settings() {
  const { prefs, save } = useAppearance()
  const { failure, run } = useAction()
  const auth = useAuth()
  const { status } = auth
  const hasData = useClassicData().status !== 'empty'
  return (
    <>
      <PageHeader title="Settings" summary="Appearance and your data on this device." />
      <div className="settings">
        <Card title="Appearance">
          <fieldset className="choices">
            <legend>Theme</legend>
            {(Object.keys(THEMES) as (keyof typeof THEMES)[]).map((option) => (
              <label key={option}>
                <input type="radio" name="theme" value={option} checked={prefs.theme === option} onChange={() => run(() => save({ ...prefs, theme: option, pageColor: null }))} />
                {THEMES[option]}
              </label>
            ))}
          </fieldset>
          <Failure>{failure}</Failure>
          <p className="muted spaced">Fonts, colors, backgrounds, motion and more are in the Personalization Studio.</p>
          <Link className="button" to="/settings/personalization">
            <Palette aria-hidden="true" />
            Open Personalization
          </Link>
        </Card>
        <Card title="Backup and restore">
          <p className="muted">Keep an encrypted copy of your account on your device{!isNative() && ' or in Google Drive'}, and restore it from there.</p>
          {status === 'signedIn' ? (
            <Link className="button" to="/settings/backup">
              <Archive aria-hidden="true" />
              Open Backup and restore
            </Link>
          ) : (
            <p className="muted">Sign in to back up your account.</p>
          )}
        </Card>
        {auth.status === 'signedIn' && <AiCard client={auth.client} />}
        <Card title="Privacy">
          <p className="muted">What LIFEORA stores, who can see it, and how to delete it.</p>
          <p className="spaced">
            <Link to="/privacy">Privacy policy</Link>
          </p>
          <p>
            <Link to="/delete-account">How to delete your account</Link>
          </p>
        </Card>
        {!isNative() && <Card title="Classic entries">
          <p className="muted">Entries from the classic app are saved in this browser only. Download a copy regularly; you can import it from the Review tab of the classic app.</p>
          <button className="button" type="button" onClick={downloadBackup} disabled={!hasData}>
            <Download aria-hidden="true" />
            Download backup
          </button>
          {!hasData && <p className="muted">There is nothing to back up yet.</p>}
        </Card>}
      </div>
      <footer className="brand-footer">
        <Wordmark />
        <p>{TAGLINE}</p>
      </footer>
    </>
  )
}
