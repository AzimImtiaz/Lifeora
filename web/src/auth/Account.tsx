import type { SupabaseClient, User } from '@supabase/supabase-js'
import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { Field, Form, Select } from '../components/form'
import { ModalButton } from '../components/Modal'
import { Card, Figures, PageHeader } from '../components/ui'
import { formatDate, localDay } from '../lib/format'
import { remember } from '../lib/saved'
import { deleteAccount } from './deleteAccount'
import { attempt } from '../lib/useRemote'
import { isNative } from '../native'
import { useOffline } from '../offline/offline'
import { useWaiting } from '../waiting/useWaiting'
import { useAuth } from './context'
import { authMessage } from './messages'
import { ProfilePhoto } from './ProfilePhoto'

interface Profile {
  display_name: string | null
  currency: string
  timezone: string
  week_starts_on: number
}
const COLUMNS = 'display_name, currency, timezone, week_starts_on'
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const currencyNames = new Intl.DisplayNames('en', { type: 'currency' })
const CURRENCIES = Intl.supportedValuesOf('currency')
const TIMEZONES = Intl.supportedValuesOf('timeZone')
/** Keeps a saved value selectable even if this browser does not list it. */
const including = (list: string[], value: string) => (list.includes(value) ? list : [value, ...list])

export function Account() {
  const auth = useAuth()
  // Keyed by user, so nothing from one account can linger on screen for the next.
  return auth.status === 'signedIn' ? <AccountPage key={auth.user.id} client={auth.client} user={auth.user} /> : null
}

function AccountPage({ client, user }: { client: SupabaseClient; user: User }) {
  const saved: unknown = useLocation().state?.saved
  const waiting = useWaiting()
  const offline = useOffline()
  const [signOutError, setSignOutError] = useState<string>()
  const signOut = async () => {
    const { error } = await client.auth.signOut({ scope: 'local' })
    setSignOutError(error ? authMessage(error) : undefined)
  }
  return (
    <>
      <PageHeader title="Account" summary={user.email ?? ''} />
      {typeof saved === 'string' && (
        <p className="notice" role="status">
          {saved}
        </p>
      )}
      <div className="settings">
        <Card title="Personal information">
          <ProfilePhoto client={client} userId={user.id} />
          <ProfileForm client={client} userId={user.id} email={user.email ?? ''} />
        </Card>
        <Card title="Account information">
          <Figures
            figures={[
              ['Email', user.email_confirmed_at ? 'Confirmed' : 'Not confirmed yet'],
              ['Member since', user.created_at ? formatDate(localDay(user.created_at)) : 'Unknown'],
              ...(user.last_sign_in_at ? ([['Last sign-in', formatDate(localDay(user.last_sign_in_at))]] as [string, string][]) : []),
            ]}
          />
          <p className="muted">Your name, email address and photo are visible only to you. LIFEORA uses the address to sign you in and to send you links you ask for.</p>
        </Card>
        <Card title="Security">
          <div className="actions">
            <Link className="button" to="/reset-password">
              Change password
            </Link>
            <button className="button" type="button" onClick={signOut}>
              Sign out
            </button>
          </div>
          {offline.steps > 0 && (
            <p className="notice">
              {offline.steps === 1 ? '1 change is' : `${offline.steps} changes are`} not in your account yet. If you sign out, {offline.steps === 1 ? 'it stays' : 'they stay'} encrypted on this device until you sign in again. <Link to="/waiting">Details</Link>
            </p>
          )}
          {waiting.length > 0 && (
            <p className="muted">
              {waiting.length === 1 ? '1 entry is' : `${waiting.length} entries are`} not in your account yet. If you sign out, {waiting.length === 1 ? 'it stays' : 'they stay'} on this device until you sign in again. <Link to="/waiting">See entries</Link>
            </p>
          )}
          {signOutError && (
            <p className="error" role="alert">
              {signOutError}
            </p>
          )}
        </Card>
        <Card title="Delete account">
          <p className="muted">
            To empty LIFEORA and keep the account, use <Link to="/settings/delete-data">Delete all data</Link>. This button deletes the account itself with every entry, file and photo in it, for good. To keep a copy, <Link to="/settings/backup">export your entries</Link> first.
          </p>
          <ModalButton className="button danger" label="Delete my account" title="Delete my account">
            {() => <DeleteForm client={client} email={user.email ?? ''} />}
          </ModalButton>
        </Card>
        {!isNative() && <Card title="Entries on this device">
          <p className="muted">Entries from the classic app are not linked to your account yet. They stay in this browser after you sign out.</p>
        </Card>}
      </div>
    </>
  )
}

function DeleteForm({ client, email }: { client: SupabaseClient; email: string }) {
  return (
    <Form submitLabel="Delete everything" validate={(v) => ({ password: v.password ? undefined : 'Enter your password.', sure: v.sure === 'DELETE' ? undefined : 'Type DELETE in capital letters.' })} onSubmit={({ password = '' }) => attempt(() => deleteAccount(client, email, password))}>
      {(errors) => (
        <>
          <p>This cannot be undone, and a backup cannot be restored into another account.</p>
          <Field label="Your password" name="password" type="password" autoComplete="current-password" error={errors.password} />
          <Field label="Type DELETE to confirm" name="sure" autoComplete="off" error={errors.sure} />
        </>
      )}
    </Form>
  )
}

function ProfileForm({ client, userId, email }: { client: SupabaseClient; userId: string; email: string }) {
  const [profile, setProfile] = useState<Profile | 'loading' | 'failed'>('loading')
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<'same' | 'changed' | 'saved'>('same')

  useEffect(() => {
    let current = true
    void client
      .from('profiles')
      .select(COLUMNS)
      .eq('user_id', userId)
      .single<Profile>()
      .then(({ data }) => {
        if (current) setProfile(data ?? 'failed')
      })
    return () => {
      current = false
    }
  }, [client, userId, attempt])

  if (profile === 'loading') return <p role="status">Loading your profile</p>
  if (profile === 'failed') {
    return (
      <div role="alert">
        <p>Your profile could not be loaded.</p>
        <button
          className="button"
          type="button"
          onClick={() => {
            setProfile('loading')
            setAttempt(attempt + 1)
          }}
        >
          Try again
        </button>
      </div>
    )
  }
  return (
    <div onChange={() => setState('changed')}>
      <Form
        submitLabel="Save profile"
        onSubmit={async (values) => {
          const { data, error } = await client
            .from('profiles')
            .update({
              display_name: values.display_name?.trim() || null,
              currency: values.currency,
              timezone: values.timezone,
              week_starts_on: Number(values.week_starts_on),
            })
            .eq('user_id', userId)
            .select(COLUMNS)
            .single<Profile>()
          if (error) return 'Your profile could not be saved. Try again in a moment.'
          setProfile(data)
          setState('saved')
          // The Dashboard starts with these the next time.
          remember(client, userId, 'profile', { device: true }).write({ week_starts_on: data.week_starts_on, currency: data.currency })
        }}
      >
        {() => (
          <>
            <Field label="Full name" name="display_name" autoComplete="name" maxLength={80} defaultValue={profile.display_name ?? ''} />
            <Field label="Email address" type="email" value={email} readOnly hint="You sign in with this address. It cannot be changed in the app yet." />
            <Select label="Currency" name="currency" defaultValue={profile.currency}>
              {including(CURRENCIES, profile.currency).map((code) => (
                <option key={code} value={code}>
                  {code} - {currencyNames.of(code)}
                </option>
              ))}
            </Select>
            <Select label="Time zone" name="timezone" defaultValue={profile.timezone}>
              {including(TIMEZONES, profile.timezone).map((zone) => (
                <option key={zone}>{zone}</option>
              ))}
            </Select>
            <Select label="Week starts on" name="week_starts_on" defaultValue={profile.week_starts_on}>
              {DAYS.map((day, index) => (
                <option key={day} value={index}>
                  {day}
                </option>
              ))}
            </Select>
          </>
        )}
      </Form>
      <p role="status">{state === 'saved' ? 'Profile saved.' : state === 'changed' ? 'You have changes that are not saved yet.' : ''}</p>
    </div>
  )
}
