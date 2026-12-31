import { useMemo, useSyncExternalStore } from 'react'
import { addDays, dateKey } from '../lib/format'
import { findPlace } from './places'
import { momentOf, prayerDay } from './shared'
import { timesFor, useTimeSettings } from './times'

const everyMinute = (onChange: () => void) => {
  const timer = setInterval(onChange, 5000)
  document.addEventListener('visibilitychange', onChange)
  return () => {
    clearInterval(timer)
    document.removeEventListener('visibilitychange', onChange)
  }
}

/** The times of today at the chosen place, whose time it is now, and the day a prayer is ticked for. */
export function usePrayerTimes() {
  const settings = useTimeSettings()
  const minute = useSyncExternalStore(everyMinute, () => Math.floor(Date.now() / 60_000))
  const today = dateKey(new Date(minute * 60_000))
  const { place: name, method, asr } = settings ?? {}
  const days = useMemo(() => {
    const place = name && findPlace(name)
    if (!place || !method || !asr) return null
    const times = timesFor(today, place, { method, asr })
    const tomorrow = timesFor(addDays(today, 1), place, { method, asr })
    return times && tomorrow ? { times, tomorrow } : null
  }, [name, method, asr, today])
  const now = new Date(minute * 60_000)
  return { settings, now, today, times: days?.times ?? null, moment: days ? momentOf(now, days.times, days.tomorrow.fajr) : null, day: prayerDay(now, days?.times.fajr ?? null) }
}
