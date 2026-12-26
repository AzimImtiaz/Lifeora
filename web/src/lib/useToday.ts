import { useSyncExternalStore } from 'react'
import { dateKey } from './format'

/** Timers pause while a device sleeps, so the date is also checked when the page is shown again. */
function subscribe(onChange: () => void) {
  const timer = setInterval(onChange, 30_000)
  document.addEventListener('visibilitychange', onChange)
  return () => {
    clearInterval(timer)
    document.removeEventListener('visibilitychange', onChange)
  }
}

/** Today's date, which changes at midnight even if the page stays open. */
export const useToday = () => useSyncExternalStore(subscribe, () => dateKey(new Date()))
