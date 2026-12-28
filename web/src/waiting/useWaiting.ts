import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { useAuth } from '../auth/context'
import { RECONNECTED } from '../lib/useRemote'
import { readWaiting, sendWaiting, watchWaiting, type Waiting } from '../lib/waiting'

const AGAIN = 30_000

/** What waits on this device for the person who is signed in. */
export function useWaiting(): Waiting[] {
  const auth = useAuth()
  const userId = auth.status === 'signedIn' ? auth.user.id : ''
  const text = useSyncExternalStore(watchWaiting, () => (userId ? JSON.stringify(readWaiting(userId)) : '[]'))
  return useMemo(() => JSON.parse(text) as Waiting[], [text])
}

function watchConnection(onChange: () => void) {
  window.addEventListener('online', onChange)
  window.addEventListener('offline', onChange)
  return () => {
    window.removeEventListener('online', onChange)
    window.removeEventListener('offline', onChange)
  }
}
export const useOnline = () => useSyncExternalStore(watchConnection, () => navigator.onLine)

/** Sends waiting entries when the app opens, when the connection returns, and now and then while some are left. */
export function useSendWaiting(waiting: Waiting[]) {
  const auth = useAuth()
  const client = auth.status === 'signedIn' ? auth.client : null
  const userId = auth.status === 'signedIn' ? auth.user.id : ''
  const some = waiting.some((item) => !item.problem)
  useEffect(() => {
    if (!client || !some) return
    const send = () => void sendWaiting(client, userId)
    send()
    const timer = setInterval(send, AGAIN)
    window.addEventListener('online', send)
    window.addEventListener(RECONNECTED, send)
    document.addEventListener('visibilitychange', send)
    return () => {
      clearInterval(timer)
      window.removeEventListener('online', send)
      window.removeEventListener(RECONNECTED, send)
      document.removeEventListener('visibilitychange', send)
    }
  }, [client, userId, some])
}
