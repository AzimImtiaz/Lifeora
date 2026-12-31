import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { isNative } from '../native'
import { CHANGED, VERSION, checkForUpdate, isNewer, isTimeToCheck, readUpdates, saveUpdates } from './check'
import { readStorage } from '../lib/storage'

const watch = (onChange: () => void) => {
  window.addEventListener(CHANGED, onChange)
  return () => window.removeEventListener(CHANGED, onChange)
}
/** What is known about newer versions, kept current on every page. */
export function useUpdates() {
  const saved = useSyncExternalStore(watch, () => readStorage('lifeora-updates'))
  return useMemo(() => {
    void saved
    const updates = readUpdates()
    return { ...updates, waiting: isNewer(updates.latest, VERSION) ? updates.latest : '' }
  }, [saved])
}

/** After the first page has loaded, so that opening the app is not slowed down. */
const PATIENCE = 8000

async function look() {
  if (document.hidden || !isTimeToCheck(readUpdates())) return
  const latest = await checkForUpdate()
  if (!isNewer(latest, VERSION) || readUpdates().told === latest) return
  const { sendUpdate } = await import('../reminders/phone')
  if (await sendUpdate(latest)) saveUpdates({ told: latest })
}

/** Looks for a newer version once a day, when the Android app is opened. The website is always the newest one. */
export function useUpdateCheck() {
  useEffect(() => {
    if (!isNative()) return
    let busy = false
    const start = () => {
      if (busy) return
      busy = true
      // Without a connection it is tried again the next time the app is opened.
      void look().catch(() => undefined).finally(() => (busy = false))
    }
    const timer = setTimeout(start, PATIENCE)
    document.addEventListener('visibilitychange', start)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', start)
    }
  }, [])
}
