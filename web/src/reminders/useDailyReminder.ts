import { useEffect } from 'react'
import { useAuth } from '../auth/context'
import { isNative } from '../native'
import { cancelReminders, renewReminders } from './phone'
import { readReminders } from './settings'

/** After the first page has loaded, so that opening the app is not slowed down. */
const PATIENCE = 6000

/** Keeps the reminders of the phone in step with the entries, whenever the app is opened or left. */
export function useDailyReminder() {
  const auth = useAuth()
  const client = auth.status === 'signedIn' ? auth.client : null
  const userId = auth.status === 'signedIn' ? auth.user.id : ''
  const signedOut = auth.status === 'signedOut'
  useEffect(() => {
    if (!isNative()) return
    // The next person on this phone must not get them.
    if (signedOut) void cancelReminders().catch(() => undefined)
    if (!client) return
    const renew = () => {
      if (readReminders(userId).on) void renewReminders(client, userId).catch(() => undefined)
    }
    const timer = setTimeout(renew, PATIENCE)
    document.addEventListener('visibilitychange', renew)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', renew)
    }
  }, [client, userId, signedOut])
}
