import { expect, it } from 'vitest'
import { momentOf, prayerDay, streakOf, SURAHS, type PrayerRow } from './shared'
import { CITIES, DISTRICTS, type Place } from './places'
import { defaultsFor, hijriDate, parseSettings, timesFor, type Method, type Times } from './times'

const DHAKA: Place = ['Dhaka', 23.8103, 90.4125]
const inZone = (times: Times | null, zone: string) =>
  Object.values(times ?? {}).map((moment: Date) => new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit' }).format(moment))
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3))

// Published by aladhan.com for the same place, method and school. Its Asr is up to two minutes earlier than the exact height of the sun gives.
it.each<[string, Place, Method, 'hanafi' | 'other', string, string]>([
  ['2026-12-31', DHAKA, 'karachi', 'hanafi', 'Asia/Dhaka', '05:20 06:40 12:01 15:46 17:22 18:43'],
  ['2026-06-21', DHAKA, 'karachi', 'hanafi', 'Asia/Dhaka', '03:44 05:12 12:00 16:41 18:48 20:16'],
  ['2026-03-21', DHAKA, 'karachi', 'other', 'Asia/Dhaka', '04:46 06:02 12:06 15:30 18:10 19:25'],
  ['2026-04-15', ['Chattogram', 22.3569, 91.7832], 'karachi', 'hanafi', 'Asia/Dhaka', '04:16 05:33 11:53 16:23 18:13 19:30'],
  ['2026-10-01', ['Makkah', 21.4225, 39.8262], 'makkah', 'other', 'Asia/Riyadh', '04:56 06:12 12:10 15:35 18:09 19:39'],
  ['2026-12-21', ['London', 51.5074, -0.1278], 'mwl', 'other', 'Europe/London', '05:59 08:04 11:59 13:37 15:53 17:51'],
])('agrees with the published times: %s %s', (day, place, method, asr, zone, published) => {
  const own = inZone(timesFor(day, place, { method, asr }), zone)
  published.split(' ').forEach((time, index) => expect(Math.abs(minutes(own[index] ?? '') - minutes(time)), `${own.join(' ')} for ${published}`).toBeLessThanOrEqual(index === 3 ? 2 : 1))
})

it('gives every place six times in order on every day, also where summer nights stay light', () => {
  for (const place of [...DISTRICTS, ...CITIES])
    for (const day of ['2027-01-01', '2027-03-20', '2027-06-21', '2027-09-23', '2027-12-21']) {
      const times = timesFor(day, place, defaultsFor(place[0]))
      const list = Object.values(times ?? {}).map((moment: Date) => moment.getTime())
      expect(list, `${place[0]} ${day}`).toHaveLength(6)
      expect([...list].sort((a, b) => a - b)).toEqual(list)
    }
  expect(timesFor('2027-06-21', ['Tromso', 69.65, 18.96], { method: 'mwl', asr: 'other' })).toBeNull()
})

it('knows whose time it is, also after midnight', () => {
  const times = timesFor('2026-12-31', DHAKA, { method: 'karachi', asr: 'hanafi' })
  const next = timesFor('2027-01-01', DHAKA, { method: 'karachi', asr: 'hanafi' })
  if (!times || !next) throw new Error('No times')
  const at = (time: string) => momentOf(new Date(`2026-12-31T${time}:00+06:00`), times, next.fajr)
  expect(at('02:00')).toMatchObject({ current: { prayer: 'isha' }, next: { prayer: 'fajr', at: times.fajr } })
  expect(at('06:00').current?.prayer).toBe('fajr')
  expect(at('08:00')).toMatchObject({ current: null, next: { prayer: 'dhuhr' } })
  expect(at('16:00').current?.prayer).toBe('asr')
  expect(at('23:00')).toMatchObject({ current: { prayer: 'isha' }, next: { at: next.fajr } })
  const night = new Date(2026, 11, 31, 1)
  expect(prayerDay(night, new Date(2026, 11, 31, 5))).toBe('2026-12-30')
  expect(prayerDay(night, null)).toBe('2026-12-30')
  expect(prayerDay(new Date(2026, 11, 31, 6), new Date(2026, 11, 31, 5))).toBe('2026-12-31')
})

it('counts days in a row, and today only when it is complete', () => {
  const full = (prayed_on: string, count = 5) => (['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'] as const).slice(0, count).map((prayer): PrayerRow => ({ id: '', prayed_on, prayer, how: 'alone' }))
  const before = [...full('2026-12-29'), ...full('2026-12-30')]
  expect(streakOf(before, '2026-12-31')).toBe(2)
  expect(streakOf([...before, ...full('2026-12-31', 4), { id: '', prayed_on: '2026-12-31', prayer: 'witr', how: 'alone' }], '2026-12-31')).toBe(2)
  expect(streakOf([...before, ...full('2026-12-31')], '2026-12-31')).toBe(3)
  expect(streakOf(full('2026-12-28'), '2026-12-31')).toBe(0)
})

it('has the Islamic date, all surahs, and ignores damaged settings', () => {
  expect(hijriDate('2026-12-31', 0)).toBe('22 Rajab 1448')
  expect(hijriDate('2026-12-31', -1)).toBe('21 Rajab 1448')
  expect([SURAHS.length, SURAHS.reduce((sum, [, verses]) => sum + verses, 0)]).toEqual([114, 6236])
  expect(DISTRICTS).toHaveLength(64)
  expect(parseSettings('{bad')).toBeNull()
  expect(parseSettings('{"place":"Nowhere"}')).toBeNull()
  expect(parseSettings('{"place":"Dhaka","method":"x","asr":"other","hijri":9}')).toEqual({ place: 'Dhaka', method: 'karachi', asr: 'other', hijri: -1 })
})
