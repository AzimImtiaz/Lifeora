import { addDays, dateKey, formatDate, fromKey } from './format'

export type Period = 'day' | 'week' | 'month' | 'year'
/** Also three months at a time, for planning ahead. */
export type Span = Period | 'quarter'
export const PERIODS: Record<Period, string> = { day: 'Day', week: 'Week', month: 'Month', year: 'Year' }

const startOfMonth = (day: string, months = 0) => {
  const date = fromKey(`${day.slice(0, 7)}-01`)
  date.setMonth(date.getMonth() + months)
  return dateKey(date)
}
const startOfQuarter = (day: string, quarters = 0) => startOfMonth(day, quarters * 3 - ((Number(day.slice(5, 7)) - 1) % 3))
const startOfYear = (day: string, years = 0) => `${Number(day.slice(0, 4)) + years}-01-01`

/** The first and last day of the period that contains `day`, moved by `offset` periods. */
export function rangeOf(period: Span, day: string, weekStartsOn: number, offset = 0): { from: string; to: string } {
  switch (period) {
    case 'day': {
      const from = addDays(day, offset)
      return { from, to: from }
    }
    case 'week': {
      const from = addDays(day, -((fromKey(day).getDay() - weekStartsOn + 7) % 7) + offset * 7)
      return { from, to: addDays(from, 6) }
    }
    case 'month':
      return { from: startOfMonth(day, offset), to: addDays(startOfMonth(day, offset + 1), -1) }
    case 'quarter':
      return { from: startOfQuarter(day, offset), to: addDays(startOfQuarter(day, offset + 1), -1) }
    case 'year':
      return { from: startOfYear(day, offset), to: addDays(startOfYear(day, offset + 1), -1) }
  }
}

export function titleOf(period: Span, { from, to }: { from: string; to: string }): string {
  if (period === 'day') return formatDate(from, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  if (period === 'week') return `${formatDate(from, { day: 'numeric', month: 'short' })} to ${formatDate(to)}`
  if (period === 'quarter') return `${formatDate(from, { month: 'long' })} to ${formatDate(to, { month: 'long', year: 'numeric' })}`
  return formatDate(from, period === 'month' ? { month: 'long', year: 'numeric' } : { year: 'numeric' })
}

/** One slot per day, or per month for a year, so quiet days still show in a chart. */
export function bucketsOf(period: Period, { from, to }: { from: string; to: string }): { key: string; label: string }[] {
  if (period === 'year') {
    return Array.from({ length: 12 }, (_, index) => startOfMonth(from, index)).map((key) => ({ key, label: formatDate(key, { month: 'short' }) }))
  }
  const buckets = []
  for (let key = from; key <= to; key = addDays(key, 1)) {
    buckets.push({ key, label: formatDate(key, period === 'month' ? { day: 'numeric' } : { weekday: 'short' }) })
  }
  return buckets
}

/** Whole weeks covering the month that contains `day`, for a calendar page. */
export const monthGrid = (day: string, weekStartsOn: number) => {
  const month = rangeOf('month', day, weekStartsOn)
  return { from: rangeOf('week', month.from, weekStartsOn).from, to: rangeOf('week', month.to, weekStartsOn).to }
}

export function daysBetween(from: string, to: string): string[] {
  const days = []
  for (let day = from; day <= to; day = addDays(day, 1)) days.push(day)
  return days
}

/** Whole days from one date to another; negative when `to` is earlier. */
export const dayCount = (from: string, to: string) => Math.round((fromKey(to).getTime() - fromKey(from).getTime()) / 86_400_000)
