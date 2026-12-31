import { addDays, dateKey } from '../lib/format'
import type { Times } from './times'

export const FARD = { fajr: 'Fajr', dhuhr: 'Dhuhr', asr: 'Asr', maghrib: 'Maghrib', isha: 'Isha' }
export type Fard = keyof typeof FARD
export const FARD_NAMES = Object.keys(FARD) as Fard[]
export const EXTRA = { witr: 'Witr', tahajjud: 'Tahajjud', ishraq: 'Ishraq', duha: 'Duha', awwabin: 'Awwabin', tarawih: 'Tarawih', nafl: 'Other nafl' }
export type Extra = keyof typeof EXTRA
export type Prayer = Fard | Extra
export const HOW = { jamaat: 'Jamaat', alone: 'Alone', qaza: 'Qaza' }
export type How = keyof typeof HOW
export interface PrayerRow {
  id: string
  prayed_on: string
  prayer: Prayer
  how: How
}
export const FASTS = { ramadan: 'Ramadan', nafl: 'Nafl', qaza: 'Qaza' }
export type FastKind = keyof typeof FASTS

export const isFard = (prayer: Prayer): prayer is Fard => Object.hasOwn(FARD, prayer)
/** Friday's midday prayer has its own name. */
export const nameOf = (prayer: Fard, day: string) => (prayer === 'dhuhr' && new Date(`${day}T12:00:00`).getDay() === 5 ? "Jumu'ah" : FARD[prayer])

/** The night before Fajr still belongs to the day before, so Isha after midnight is ticked on the right day. */
export function prayerDay(now: Date, fajrToday: Date | null): string {
  const today = dateKey(now)
  return (fajrToday ? now < fajrToday : now.getHours() < 3) ? addDays(today, -1) : today
}

export interface Moment {
  /** The prayer whose time it is. None between sunrise and Dhuhr. */
  current: { prayer: Fard; until: Date } | null
  next: { prayer: Fard; at: Date }
}
export function momentOf(now: Date, today: Times, tomorrowFajr: Date): Moment {
  const { fajr, sunrise, dhuhr, asr, maghrib, isha } = today
  if (now < fajr) return { current: { prayer: 'isha', until: fajr }, next: { prayer: 'fajr', at: fajr } }
  if (now < sunrise) return { current: { prayer: 'fajr', until: sunrise }, next: { prayer: 'dhuhr', at: dhuhr } }
  if (now < dhuhr) return { current: null, next: { prayer: 'dhuhr', at: dhuhr } }
  if (now < asr) return { current: { prayer: 'dhuhr', until: asr }, next: { prayer: 'asr', at: asr } }
  if (now < maghrib) return { current: { prayer: 'asr', until: maghrib }, next: { prayer: 'maghrib', at: maghrib } }
  if (now < isha) return { current: { prayer: 'maghrib', until: isha }, next: { prayer: 'isha', at: isha } }
  return { current: { prayer: 'isha', until: tomorrowFajr }, next: { prayer: 'fajr', at: tomorrowFajr } }
}

export const HOWS = Object.keys(HOW) as How[]
/** How often each of the five was prayed in each way. `past` is the number of days that are over; today can still be prayed, so nothing of it is open. */
export function countPrayers(rows: PrayerRow[], past: number, today: string) {
  const each = FARD_NAMES.map((prayer) => {
    const of = (how: How) => rows.filter((row) => row.prayer === prayer && row.how === how).length
    const [jamaat, alone, qaza] = [of('jamaat'), of('alone'), of('qaza')]
    return { prayer, jamaat, alone, qaza, open: Math.max(0, past - rows.filter((row) => row.prayer === prayer && row.prayed_on < today).length) }
  })
  const sum = (key: How | 'open') => each.reduce((total, row) => total + row[key], 0)
  return { each, jamaat: sum('jamaat'), alone: sum('alone'), qaza: sum('qaza'), open: sum('open') }
}
/** Days in a row with all five, up to today. Today counts once it is complete and does not break the row before. */
export function streakOf(rows: PrayerRow[], today: string): number {
  const counts = new Map<string, number>()
  for (const row of rows) if (isFard(row.prayer)) counts.set(row.prayed_on, (counts.get(row.prayed_on) ?? 0) + 1)
  let day = counts.get(today) === 5 ? today : addDays(today, -1)
  let streak = 0
  while (counts.get(day) === 5) {
    streak++
    day = addDays(day, -1)
  }
  return streak
}

/** Name and number of verses of each surah. */
export const SURAHS: [string, number][] = [
  ['Al-Fatiha', 7],
  ['Al-Baqarah', 286],
  ['Al Imran', 200],
  ['An-Nisa', 176],
  ['Al-Maidah', 120],
  ["Al-An'aam", 165],
  ["Al-A'raaf", 206],
  ['Al-Anfaal', 75],
  ['At-Tawba', 129],
  ['Yunus', 109],
  ['Hud', 123],
  ['Yusuf', 111],
  ["Ar-Ra'd", 43],
  ['Ibrahim', 52],
  ['Al-Hijr', 99],
  ['An-Nahl', 128],
  ['Al-Isra', 111],
  ['Al-Kahf', 110],
  ['Maryam', 98],
  ['Ta-Ha', 135],
  ['Al-Anbiyaa', 112],
  ['Al-Hajj', 78],
  ['Al-Muminoon', 118],
  ['An-Nur', 64],
  ['Al-Furqaan', 77],
  ["Ash-Shu'araa", 227],
  ['An-Naml', 93],
  ['Al-Qasas', 88],
  ['Al-Ankaboot', 69],
  ['Ar-Rum', 60],
  ['Luqman', 34],
  ['As-Sajdah', 30],
  ['Al-Ahzaab', 73],
  ['Saba', 54],
  ['Faatir', 45],
  ['Ya-Sin', 83],
  ['As-Saaffaat', 182],
  ['Saad', 88],
  ['Az-Zumar', 75],
  ['Ghafir', 85],
  ['Fussilat', 54],
  ['Ash-Shura', 53],
  ['Az-Zukhruf', 89],
  ['Ad-Dukhaan', 59],
  ['Al-Jaathiya', 37],
  ['Al-Ahqaf', 35],
  ['Muhammad', 38],
  ['Al-Fath', 29],
  ['Al-Hujuraat', 18],
  ['Qaaf', 45],
  ['Adh-Dhaariyat', 60],
  ['At-Tur', 49],
  ['An-Najm', 62],
  ['Al-Qamar', 55],
  ['Ar-Rahman', 78],
  ['Al-Waqiah', 96],
  ['Al-Hadid', 29],
  ['Al-Mujaadila', 22],
  ['Al-Hashr', 24],
  ['Al-Mumtahana', 13],
  ['As-Saff', 14],
  ["Al-Jumu'a", 11],
  ['Al-Munaafiqoon', 11],
  ['At-Taghaabun', 18],
  ['At-Talaaq', 12],
  ['At-Tahrim', 12],
  ['Al-Mulk', 30],
  ['Al-Qalam', 52],
  ['Al-Haaqqa', 52],
  ["Al-Ma'aarij", 44],
  ['Nooh', 28],
  ['Al-Jinn', 28],
  ['Al-Muzzammil', 20],
  ['Al-Muddaththir', 56],
  ['Al-Qiyaama', 40],
  ['Al-Insaan', 31],
  ['Al-Mursalaat', 50],
  ['An-Naba', 40],
  ["An-Naazi'aat", 46],
  ['Abasa', 42],
  ['At-Takwir', 29],
  ['Al-Infitaar', 19],
  ['Al-Mutaffifin', 36],
  ['Al-Inshiqaaq', 25],
  ['Al-Burooj', 22],
  ['At-Taariq', 17],
  ["Al-A'laa", 19],
  ['Al-Ghaashiya', 26],
  ['Al-Fajr', 30],
  ['Al-Balad', 20],
  ['Ash-Shams', 15],
  ['Al-Lail', 21],
  ['Ad-Dhuhaa', 11],
  ['Ash-Sharh', 8],
  ['At-Tin', 8],
  ['Al-Alaq', 19],
  ['Al-Qadr', 5],
  ['Al-Bayyina', 8],
  ['Az-Zalzala', 8],
  ['Al-Aadiyaat', 11],
  ["Al-Qaari'a", 11],
  ['At-Takaathur', 8],
  ['Al-Asr', 3],
  ['Al-Humaza', 9],
  ['Al-Fil', 5],
  ['Quraish', 4],
  ["Al-Maa'un", 7],
  ['Al-Kawthar', 3],
  ['Al-Kaafiroon', 6],
  ['An-Nasr', 3],
  ['Al-Masad', 5],
  ['Al-Ikhlas', 4],
  ['Al-Falaq', 5],
  ['An-Nas', 6],
]
