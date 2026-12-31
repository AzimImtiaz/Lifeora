import { useEffect } from 'react'
import { useAuth } from '../auth/context'
import { isNative } from '../native'

/** Long after the first page, because a backup reads everything. */
const PATIENCE = 20_000

export function useAutomaticBackup() {
  const auth = useAuth()
  const client = auth.status === 'signedIn' ? auth.client : null
  const userId = auth.status === 'signedIn' ? auth.user.id : ''
  useEffect(() => {
    if (!isNative() || !client) return
    const look = async () => {
      const { automaticDue, backUpNow } = await import('./automatic')
      // What went wrong is kept and shown on the backup page. The next opening tries again.
      if (automaticDue(userId)) await backUpNow(client, userId).catch(() => undefined)
    }
    let timer = setTimeout(() => void look(), PATIENCE)
    // The app can stay open in the background for days, so coming back to it counts as opening it.
    const back = () => {
      clearTimeout(timer)
      if (document.visibilityState === 'visible') timer = setTimeout(() => void look(), PATIENCE)
    }
    document.addEventListener('visibilitychange', back)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', back)
    }
  }, [client, userId])
}
