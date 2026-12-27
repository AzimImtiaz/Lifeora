import { Download } from 'lucide-react'
import { useOutletContext } from 'react-router'
import { Card, PageHeader } from '../components/ui'
import { CLASSIC_KEY } from '../data/classic'
import { Wordmark } from '../components/Logo'
import { useClassicData } from '../data/useClassicData'
import { TAGLINE } from '../lib/brand'
import { downloadFile } from '../lib/csv'
import { dateKey } from '../lib/format'
import { readStorage } from '../lib/storage'
import { THEMES, type useTheme } from '../lib/theme'

const THEME_LABELS = { dark: 'Dark', light: 'Light', system: 'Match device' }

function downloadBackup() {
  const saved = readStorage(CLASSIC_KEY)
  if (!saved) return
  downloadFile(`lifeora-backup-${dateKey(new Date())}.json`, saved, 'application/json')
}

export function Settings() {
  const [theme, setTheme] = useOutletContext<ReturnType<typeof useTheme>>()
  const hasData = useClassicData().status !== 'empty'
  return (
    <>
      <PageHeader title="Settings" summary="Appearance and your data on this device." />
      <div className="settings">
        <Card title="Appearance">
          <fieldset className="choices">
            <legend>Theme</legend>
            {THEMES.map((option) => (
              <label key={option}>
                <input type="radio" name="theme" value={option} checked={theme === option} onChange={() => setTheme(option)} />
                {THEME_LABELS[option]}
              </label>
            ))}
          </fieldset>
        </Card>
        <Card title="Your data">
          <p className="muted">Entries from the classic app are saved in this browser only. Download a copy regularly; you can import it from the Review tab of the classic app.</p>
          <button className="button" type="button" onClick={downloadBackup} disabled={!hasData}>
            <Download aria-hidden="true" />
            Download backup
          </button>
          {!hasData && <p className="muted">There is nothing to back up yet.</p>}
        </Card>
      </div>
      <footer className="brand-footer">
        <Wordmark />
        <p>{TAGLINE}</p>
      </footer>
    </>
  )
}
