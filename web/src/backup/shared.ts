import { useEffect } from 'react'
import { dateKey, formatNumber } from '../lib/format'
import { EXTENSION } from './format'

export function formatSize(bytes: number) {
  const [size, unit] = bytes < 1024 * 1024 ? [Math.max(1, Math.round(bytes / 1024)), 'KB'] : [Math.round(bytes / 1024 / 102.4) / 10, 'MB']
  return `${formatNumber(size)} ${unit}`
}

export const fileName = (created: Date) => `lifeora-backup-${dateKey(created)}-${String(created.getHours()).padStart(2, '0')}${String(created.getMinutes()).padStart(2, '0')}${EXTENSION}`

/** The browser asks before the page is closed while something is running. */
export function useStayOnPage(busy: boolean) {
  useEffect(() => {
    if (!busy) return
    const ask = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [busy])
}

export const MIN_PASSWORD = 10
export const passwordErrors = ({ password = '', again }: Record<string, string>) => ({
  password: password.length < MIN_PASSWORD ? `Use at least ${MIN_PASSWORD} characters.` : undefined,
  again: password.length >= MIN_PASSWORD && password !== again ? 'The two passwords are different.' : undefined,
})
