import { useCallback, useState } from 'react'
import { useAuth } from '../auth/context'
import { Select } from '../components/form'
import { RemoteView } from '../components/RemoteView'
import { BackLink, Card, Failure, PageHeader } from '../components/ui'
import { useAction } from '../lib/useAction'
import { useRemote } from '../lib/useRemote'
import { isNative } from '../native'
import { abilityOf, hidePreview, proveOwner, type Ability } from './phone'
import { DELAYS, readLock, saveLock } from './settings'

const ABILITIES: Record<Ability, string> = {
  fingerprint: 'Opens with your fingerprint or face, or with the PIN, pattern or password of the phone.',
  code: 'No fingerprint is set up on this phone, so LIFEORA opens with its PIN, pattern or password. Add a fingerprint in the phone settings to use it here.',
  none: 'This phone has no screen lock. Set up a PIN and a fingerprint in the phone settings first, then come back.',
}

export function AppLockPage() {
  const auth = useAuth()
  return (
    <>
      <BackLink to="/settings">Settings</BackLink>
      <PageHeader title="App lock" summary="Ask for your fingerprint before LIFEORA opens." />
      <div className="settings">
        {!isNative() ? (
          <Card title="In the Android app">
            <p>App lock works in the Android app. In a browser, lock your computer or sign out when you leave it.</p>
          </Card>
        ) : (
          auth.status === 'signedIn' && <OnPhone key={auth.user.id} userId={auth.user.id} />
        )}
      </div>
    </>
  )
}

function OnPhone({ userId }: { userId: string }) {
  const ability = useRemote(useCallback(() => abilityOf(), []))
  const [lock, setLock] = useState(() => readLock(userId))
  const { busy, failure, run } = useAction()
  const change = (next: typeof lock) => {
    saveLock(userId, next)
    setLock(next)
    void hidePreview(next.on)
  }
  return (
    <RemoteView remote={ability}>
      {(able) => (
        <>
          <Card title="Lock">
            <p role="status">{lock.on ? 'App lock is on.' : 'App lock is off.'}</p>
            <p className="muted">{ABILITIES[able]}</p>
            <button
              className="button spaced"
              type="button"
              disabled={busy || (!lock.on && able === 'none')}
              // Both ways need the owner, so nobody who finds the phone unlocked can change it.
              onClick={() => run(async () => proveOwner(lock.on ? 'Turn off app lock' : 'Turn on app lock').then(() => change({ ...lock, on: !lock.on })))}
            >
              {lock.on ? 'Turn off app lock' : 'Turn on app lock'}
            </button>
            <Failure>{failure}</Failure>
            {lock.on && (
              <Select label="Lock again" value={lock.minutes} disabled={busy} onChange={(event) => change({ ...lock, minutes: Number(event.target.value) })}>
                {DELAYS.map((minutes) => (
                  <option key={minutes} value={minutes}>
                    {minutes ? `After ${minutes} ${minutes === 1 ? 'minute' : 'minutes'} away` : 'As soon as I leave the app'}
                  </option>
                ))}
              </Select>
            )}
          </Card>
          <Card title="Good to know">
            <p className="muted">The phone checks the fingerprint and tells LIFEORA only whether it matched. LIFEORA never sees or stores it. While the lock is on, the list of recent apps does not show your entries.</p>
            <p className="muted spaced">Anyone who knows the PIN of this phone can open LIFEORA too. If nothing works, sign out on the lock screen and sign in with your password; your entries are safe in your account.</p>
          </Card>
        </>
      )}
    </RemoteView>
  )
}
