import { useEffect, useState } from 'react'
import { readStorage, writeStorage } from './storage'

export const THEMES = ['dark', 'light', 'system'] as const
export type Theme = (typeof THEMES)[number]

const KEY = 'syntra-theme'
const LIGHT_QUERY = '(prefers-color-scheme: light)'

export function savedTheme(): Theme {
  const value = readStorage(KEY)
  return THEMES.find((theme) => theme === value) ?? 'dark'
}

function applyTheme(theme: Theme) {
  const light = theme === 'light' || (theme === 'system' && matchMedia(LIGHT_QUERY).matches)
  document.documentElement.dataset.theme = light ? 'light' : 'dark'
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', light ? '#f3f6f9' : '#0d1522')
}

export function useTheme() {
  const [theme, setTheme] = useState(savedTheme)
  useEffect(() => {
    applyTheme(theme)
    writeStorage(KEY, theme)
    if (theme !== 'system') return
    const media = matchMedia(LIGHT_QUERY)
    const update = () => applyTheme('system')
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [theme])
  return [theme, setTheme] as const
}
