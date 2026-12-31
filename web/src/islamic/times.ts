import { useSyncExternalStore } from 'react'
import { localTime } from '../lib/format'
import { readStorage, writeStorage } from '../lib/storage'
import { findPlace, inBangladesh, type Place } from './places'

/** Angles of the sun below the horizon. Umm al-Qura has Isha a fixed time after Maghrib. */
export const METHODS = {
  karachi: { label: 'Karachi (Bangladesh, India, Pakistan)', fajr: 18, isha: 18 },
  mwl: { label: 'Muslim World League', fajr: 18, isha: 17 },
  makkah: { label: 'Umm al-Qura, Makkah', fajr: 18.5, minutes: 90 },
  egypt: { label: 'Egypt', fajr: 19.5, isha: 17.5 },
  isna: { label: 'North America (ISNA)', fajr: 15, isha: 15 },
}
export type Method = keyof typeof METHODS
/** When Asr begins: a shadow twice the height of an object, or once. */
export const ASR = { hanafi: 'Hanafi', other: 'Shafi, Maliki, Hanbali' }
export interface TimeSettings {
  place: string
  method: Method
  asr: keyof typeof ASR
  /** Days added to the calculated Islamic date, because it depends on where the moon was seen. */
  hijri: number
}
export interface Times {
  fajr: Date
  sunrise: Date
  dhuhr: Date
  asr: Date
  maghrib: Date
  isha: Date
}

const RAD = Math.PI / 180
const sin = (degrees: number) => Math.sin(degrees * RAD)
const cos = (degrees: number) => Math.cos(degrees * RAD)
const wrap = (value: number, around: number) => ((value % around) + around) % around

/** Where the sun is at a moment, counted in days from noon UTC on 1 January 2000. */
function sun(days: number) {
  const anomaly = wrap(357.529 + 0.98560028 * days, 360)
  const mean = wrap(280.459 + 0.98564736 * days, 360)
  const longitude = mean + 1.915 * sin(anomaly) + 0.02 * sin(2 * anomaly)
  const tilt = 23.439 - 0.00000036 * days
  const ascension = wrap(Math.atan2(cos(tilt) * sin(longitude), cos(longitude)) / RAD / 15, 24)
  // Minutes by which a sundial is ahead of a clock, in hours. Kept near zero around the turn of the day.
  const ahead = wrap(mean / 15 - ascension + 12, 24) - 12
  return { declination: Math.asin(sin(tilt) * sin(longitude)) / RAD, ahead }
}

/** The times of one day. null where the sun does not rise or set on that day. */
export function timesFor(day: string, [, latitude, longitude]: Place, { method, asr }: Pick<TimeSettings, 'method' | 'asr'>): Times | null {
  const start = Date.parse(`${day}T00:00:00Z`)
  const days = start / 86_400_000 - 10957.5
  const noonAt = (hour: number) => 12 - sun(days + hour / 24).ahead - longitude / 15
  /** Hours UTC at which the sun is at a height, before (-1) or after (1) noon. The second round uses the sun of that very hour. */
  const at = (height: (declination: number) => number, side: 1 | -1) => {
    let hour = noonAt(12 - longitude / 15)
    for (let round = 0; round < 3; round++) {
      const { declination } = sun(days + hour / 24)
      const part = (sin(height(declination)) - sin(latitude) * sin(declination)) / (cos(latitude) * cos(declination))
      hour = noonAt(hour) + (side * Math.acos(part)) / RAD / 15
    }
    return hour
  }
  const rule = METHODS[method]
  const sunrise = at(() => -0.833, -1)
  const maghrib = at(() => -0.833, 1)
  const shadow = asr === 'hanafi' ? 2 : 1
  const afternoon = at((declination) => Math.atan(1 / (shadow + Math.tan(Math.abs(latitude - declination) * RAD))) / RAD, 1)
  if ([sunrise, maghrib, afternoon].some(Number.isNaN)) return null
  // Far from the equator the summer night never gets that dark. Then a part of the night is used instead.
  const night = 24 - (maghrib - sunrise)
  const limit = (hour: number, angle: number, from: number, side: 1 | -1) => {
    const longest = (night * angle) / 60
    return Number.isNaN(hour) || Math.abs(hour - from) > longest ? from + side * longest : hour
  }
  const fajr = limit(
    at(() => -rule.fajr, -1),
    rule.fajr,
    sunrise,
    -1,
  )
  const isha =
    'minutes' in rule
      ? maghrib + rule.minutes / 60
      : limit(
          at(() => -rule.isha, 1),
          rule.isha,
          maghrib,
          1,
        )
  const moment = (hour: number) => new Date(Math.round((start + hour * 3_600_000) / 60_000) * 60_000)
  return { fajr: moment(fajr), sunrise: moment(sunrise), dhuhr: moment(noonAt(12 - longitude / 15)), asr: moment(afternoon), maghrib: moment(maghrib), isha: moment(isha) }
}

/** Kept on this device, because a phone can be in another place than the computer at home. */
const KEY = 'lifeora-prayer-times'
const CHANGED = 'lifeora-prayer-times-changed'
const subscribe = (onChange: () => void) => {
  window.addEventListener(CHANGED, onChange)
  window.addEventListener('storage', onChange)
  return () => {
    window.removeEventListener(CHANGED, onChange)
    window.removeEventListener('storage', onChange)
  }
}
export const defaultsFor = (place: string): TimeSettings => (inBangladesh(place) ? { place, method: 'karachi', asr: 'hanafi', hijri: -1 } : { place, method: 'mwl', asr: 'other', hijri: 0 })
/** Someone whose clock is set to Dhaka sees times at once. Everyone else chooses a place first. */
const usual = () => (Intl.DateTimeFormat().resolvedOptions().timeZone === 'Asia/Dhaka' ? defaultsFor('Dhaka') : null)

export function parseSettings(text: string | null): TimeSettings | null {
  try {
    const saved = JSON.parse(text ?? 'null') as Partial<TimeSettings> | null
    if (!saved || !findPlace(String(saved.place))) return null
    const defaults = defaultsFor(String(saved.place))
    return {
      place: defaults.place,
      method: saved.method && Object.hasOwn(METHODS, saved.method) ? saved.method : defaults.method,
      asr: saved.asr && Object.hasOwn(ASR, saved.asr) ? saved.asr : defaults.asr,
      hijri: [-1, 0, 1].includes(Number(saved.hijri)) ? Number(saved.hijri) : defaults.hijri,
    }
  } catch {
    return null
  }
}
export function saveTimeSettings(settings: TimeSettings) {
  writeStorage(KEY, JSON.stringify(settings))
  window.dispatchEvent(new Event(CHANGED))
}
export function useTimeSettings(): TimeSettings | null {
  const text = useSyncExternalStore(subscribe, () => readStorage(KEY) ?? '')
  return parseSettings(text || null) ?? usual()
}

export const clock = (moment: Date) => localTime(moment.toISOString())

/** 22 Rajab 1448, or empty on a device that does not know this calendar. */
export function hijriDate(day: string, shift: number): string {
  try {
    const date = new Date(`${day}T12:00:00`)
    date.setDate(date.getDate() + shift)
    const parts = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' }).formatToParts(date)
    const of = (type: string) => parts.find((part) => part.type === type)?.value ?? ''
    return Number(of('year')) < 1700 ? `${of('day')} ${of('month')} ${of('year')}` : ''
  } catch {
    return ''
  }
}
