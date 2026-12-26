import { useMemo, useSyncExternalStore } from 'react'
import { readStorage } from '../lib/storage'
import { CLASSIC_KEY, parseClassic } from './classic'

/** Updates when the classic app saves in another tab, or when this tab regains focus. */
function subscribe(onChange: () => void) {
  window.addEventListener('storage', onChange)
  window.addEventListener('focus', onChange)
  return () => {
    window.removeEventListener('storage', onChange)
    window.removeEventListener('focus', onChange)
  }
}

export function useClassicData() {
  const saved = useSyncExternalStore(subscribe, () => readStorage(CLASSIC_KEY))
  return useMemo(() => parseClassic(saved), [saved])
}
