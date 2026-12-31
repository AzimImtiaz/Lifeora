import { Archive, Bell, ChevronRight, CircleUserRound, Download, FileText, Fingerprint, KeyRound, ListChecks, Palette, Sparkles, Trash2, UserX, type LucideIcon, CloudOff } from 'lucide-react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { useCallback, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { createAiApi } from '../ai/api'
import { readChoice, saveChoice } from '../ai/choice'
import { SERVICES } from '../ai/services'
import { useAppearance } from '../appearance/context'
import { useAuth } from '../auth/context'
import { readAutomatic } from '../backup/automatic'
import { readReminder } from '../backup/reminder'
import { FoldCard } from '../components/Phone'
import { Card, Failure, PageHeader } from '../components/ui'
import { CLASSIC_KEY } from '../data/classic'
import { Wordmark } from '../components/Logo'
import { useClassicData } from '../data/useClassicData'
import { TAGLINE } from '../lib/brand'
import { isNative } from '../native'
import { useOffline } from '../offline/offline'
import { downloadFile } from '../lib/csv'
import { dateKey, formatDate, localDay } from '../lib/format'
import { readStorage } from '../lib/storage'
import { useAction } from '../lib/useAction'
import { useRemote } from '../lib/useRemote'
import { readLock } from '../lock/settings'
import { readReminders } from '../reminders/settings'
import { SectionOrder } from './SectionOrder'
import { UpdateCard } from '../updates/UpdateCard'
import { OPTIONAL, showSection, useSections, type OptionalSection } from '../sections'

const THEMES = { dark: 'Dark', light: 'Light', system: 'Match device' }

function downloadBackup() {
  const saved = readStorage(CLASSIC_KEY)
  if (!saved) return
  downloadFile(`lifeora-backup-${dateKey(new Date())}.json`, saved, 'application/json')
}

/** One line that opens a page of its own. */
function Row({ to, icon: Icon, label, children }: { to: string; icon: LucideIcon; label: string; children: ReactNode }) {
  return (
    <li>
      <Link to={to}>
        <Icon aria-hidden="true" />
        <span>
          <strong>{label}</strong>
          <span className="muted">{children}</span>
        </span>
        <ChevronRight aria-hidden="true" />
      </Link>
    </li>
  )
}

function backupState(userId: string) {
  const { last } = readReminder(userId)
  const automatic = isNative() && readAutomatic(userId).often !== 'off' ? 'Automatic. ' : ''
  return automatic + (last ? `Last one from this device: ${formatDate(localDay(last))}` : 'No backup from this device yet')
}

export function Settings() {
  const { prefs, save } = useAppearance()
  const { failure, run } = useAction()
  const auth = useAuth()
  const userId = auth.status === 'signedIn' ? auth.user.id : null
  const hasData = useClassicData().status !== 'empty'
  const offline = useOffline()
  const shown = useSections()
  const reminder = userId ? readReminders(userId) : null
  return (
    <>
      <PageHeader title="Settings" summary={userId ? 'Your account, your look, your data and your security.' : 'Your look and your data on this device.'} />
      <div className="settings">
        {userId ? (
          <Card title="Account">
            <ul className="setting-rows">
              <Row to="/account" icon={CircleUserRound} label="Personal information">
                Name, photo, email address, currency and time zone
              </Row>
            </ul>
          </Card>
        ) : (
          <Card title="Account">
            <p>Sign in to back up your account.</p>
            <p className="muted">
              Backups can be kept on your device
              {!isNative() && ' or in Google Drive'}. Reminders and security have their settings here too.
            </p>
            {auth.status === 'signedOut' && (
              <Link className="button spaced" to="/login">
                Sign in
              </Link>
            )}
          </Card>
        )}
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
          <ul className="setting-rows after">
            <Row to="/settings/personalization" icon={Palette} label="Personalization">
              Fonts, colors, backgrounds and motion
            </Row>
          </ul>
        </Card>
        <SectionOrder />
        <FoldCard title="Sections to show" hint={(Object.keys(OPTIONAL) as OptionalSection[]).map((name) => OPTIONAL[name].label).join(', ')}>
          <fieldset className="check-list">
            <legend>Turn off what you do not need</legend>
            {(Object.keys(OPTIONAL) as OptionalSection[]).map((name) => (
              <label key={name}>
                <input type="checkbox" checked={shown(name)} onChange={(event) => showSection(name, event.target.checked)} />
                {`${OPTIONAL[name].label}: ${OPTIONAL[name].summary.toLowerCase()}`}
              </label>
            ))}
          </fieldset>
          <p className="muted">A section that is off is left out of the menu, the dashboard, search and reminders on this device. Its entries stay in your account and come back when you turn it on.</p>
        </FoldCard>
        {userId && (
          <Card title="Notifications">
            <ul className="setting-rows">
              <Row to="/settings/daily-reminder" icon={Bell} label="Daily reminder">
                {!isNative() ? 'In the Android app' : reminder?.on ? `Every day at ${reminder.time}` : 'Off'}
              </Row>
              <Row to="/tasks/reminders" icon={ListChecks} label="Task reminders">
                When a task counts as due soon
              </Row>
            </ul>
          </Card>
        )}
        {userId && (
          <Card title="Security">
            <ul className="setting-rows">
              <Row to="/settings/app-lock" icon={Fingerprint} label="App lock">
                {!isNative() ? 'In the Android app' : readLock(userId).on ? 'On' : 'Off'}
              </Row>
              <Row to="/reset-password" icon={KeyRound} label="Change password">
                For signing in to LIFEORA
              </Row>
            </ul>
          </Card>
        )}
        <Card title="Data and privacy">
          <ul className="setting-rows">
            {userId && (
              <Row to="/waiting" icon={CloudOff} label="Without a connection">
                {!isNative() && !offline.wanted ? 'In the Android app' : !offline.wanted ? 'Off' : offline.problems.length ? 'Needs your decision' : offline.steps ? `${offline.steps === 1 ? '1 change is' : `${offline.steps} changes are`} sent later` : offline.copiedAt ? 'Every page works offline' : 'No copy yet'}
              </Row>
            )}
            {userId && (
              <Row to="/settings/backup" icon={Archive} label="Backup and restore">
                {backupState(userId)}
              </Row>
            )}
            <Row to="/privacy" icon={FileText} label="Privacy policy">
              What LIFEORA stores and who can see it
            </Row>
            {userId && (
              <Row to="/settings/delete-data" icon={Trash2} label="Delete all data">
                Empties LIFEORA. Your account stays
              </Row>
            )}
            <Row to="/delete-account" icon={UserX} label="Delete account">
              How to delete the account itself
            </Row>
          </ul>
        </Card>
        {auth.status === 'signedIn' && <AssistantCard key={auth.user.id} client={auth.client} userId={auth.user.id} />}
        {!isNative() && (
          <Card title="Classic entries">
            <p className="muted">Entries from the classic app are saved in this browser only. Download a copy regularly; you can import it from the Review tab of the classic app.</p>
            <button className="button" type="button" onClick={downloadBackup} disabled={!hasData}>
              <Download aria-hidden="true" />
              Download backup
            </button>
            {!hasData && <p className="muted">There is nothing to back up yet.</p>}
          </Card>
        )}
        <UpdateCard />
      </div>
      <footer className="brand-footer">
        <Wordmark />
        <p>{TAGLINE}</p>
      </footer>
    </>
  )
}

function AssistantCard({ client, userId }: { client: SupabaseClient; userId: string }) {
  const [choice, setChoice] = useState(() => readChoice(userId))
  const { off, own } = choice
  const { data } = useRemote(
    useCallback(async () => {
      // Turned off means that nothing at all is sent.
      if (off) return null
      const found = await createAiApi(client).allowance()
      saveChoice(userId, { offered: found.allowed, asked: Date.now() })
      return found
    }, [client, userId, off]),
  )
  const ready = (data ? data.allowed : choice.offered) || own.length > 0
  const ownPossible = own.length > 0 || (data?.own?.length ?? 0) > 0
  if (!off && !ready && !ownPossible) return null
  return (
    <Card title="AI Assistant">
      {!off && (
        <ul className="setting-rows">
          {ready && (
            <Row to="/assistant" icon={Sparkles} label="Open AI Assistant">
              Help with study plans, tasks and your time
            </Row>
          )}
          {ownPossible && (
            <Row to="/settings/ai-keys" icon={KeyRound} label="Your own AI keys">
              {own.length ? `Saved for ${own.map((id) => SERVICES[id]?.name ?? id).join(', ')}` : 'Use AI with your own account at an AI company'}
            </Row>
          )}
        </ul>
      )}
      <label className={off ? 'check-line' : 'check-line after'}>
        <input type="checkbox" checked={!off} onChange={(event) => setChoice(saveChoice(userId, { off: !event.target.checked }))} />
        Use AI on this device
      </label>
      <p className="muted">When it is off, LIFEORA shows no AI and sends nothing to it.</p>
    </Card>
  )
}
