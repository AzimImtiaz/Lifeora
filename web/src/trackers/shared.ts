import { sum } from '../lib/amounts'
import { addDays, formatDate, formatMoney, formatNumber } from '../lib/format'
import { dayCount, rangeOf } from '../lib/period'
import type { FieldType, Frequency, GoalPeriod, Tracker, TrackerField, TrackerGoal, TrackerRecord, Value } from './api'

export const FIELD_TYPES: Record<FieldType, string> = {
  number: 'Number',
  currency: 'Currency',
  checkbox: 'Checkbox',
  dropdown: 'Dropdown',
  text: 'Text',
  long_text: 'Long text',
  date: 'Date',
  time: 'Time',
}
export const FREQUENCIES: Record<Frequency, string> = { daily: 'Every day', weekly: 'Every week', monthly: 'Every month', custom: 'Every few days' }
export const GOAL_PERIODS: Record<GoalPeriod, string> = { daily: 'Each day', weekly: 'Each week', monthly: 'Each month', yearly: 'Each year', once: 'In total' }
export const isNumeric = (field: Pick<TrackerField, 'type'>) => field.type === 'number' || field.type === 'currency'

export function formatValue({ type, unit }: Pick<TrackerField, 'type' | 'unit'>, value: Value | undefined, currency: string): string {
  if (value === undefined || value === '') return ''
  if (type === 'currency') return formatMoney(Number(value), currency)
  if (type === 'number') return [formatNumber(Number(value)), unit].filter(Boolean).join(' ')
  if (type === 'checkbox') return value ? 'Yes' : 'No'
  if (type === 'date') return formatDate(String(value))
  return String(value)
}

/** The next day this tracker expects a record. Without any record that is today. */
export function nextOn({ frequency, every_days, last_on }: Pick<Tracker, 'frequency' | 'every_days' | 'last_on'>, today: string): string {
  if (!last_on) return today
  if (frequency === 'monthly') {
    // The same day next month, or its last day when that month is shorter.
    const next = rangeOf('month', last_on, 0, 1)
    const same = `${next.from.slice(0, 8)}${last_on.slice(8)}`
    return same > next.to ? next.to : same
  }
  return addDays(last_on, frequency === 'daily' ? 1 : frequency === 'weekly' ? 7 : (every_days ?? 1))
}
export function dueText(tracker: Tracker, today: string) {
  if (tracker.archived) return { late: false, text: 'Archived' }
  if (!tracker.last_on) return { late: false, text: 'No records yet' }
  const left = dayCount(today, nextOn(tracker, today))
  if (left > 0) return { late: false, text: tracker.last_on === today ? 'Recorded today' : `Next in ${left} ${left === 1 ? 'day' : 'days'}` }
  return left === 0 ? { late: false, text: 'Due today' } : { late: true, text: `Due since ${formatDate(addDays(today, left))}` }
}

const numbersOf = (records: TrackerRecord[], field: string) => records.flatMap(({ data }) => (typeof data[field] === 'number' ? [data[field]] : []))
export function figuresOf(records: TrackerRecord[], field: TrackerField) {
  const values = numbersOf(records, field.id)
  if (!values.length) return null
  // Whole cents for money; other numbers may have more decimals.
  const total = field.type === 'currency' ? sum(values) : Number(values.reduce((all, value) => all + value, 0).toFixed(6))
  return { count: values.length, total, average: total / values.length, low: Math.min(...values), high: Math.max(...values) }
}

export function goalProgress(goal: TrackerGoal, records: TrackerRecord[], today: string, weekStartsOn: number) {
  const range = goal.period === 'once' ? { from: goal.starts_on, to: '9999-12-31' } : rangeOf(goal.period === 'daily' ? 'day' : goal.period === 'weekly' ? 'week' : goal.period === 'monthly' ? 'month' : 'year', today, weekStartsOn)
  const inside = records.filter((record) => record.recorded_on >= range.from && record.recorded_on <= range.to)
  const value = goal.metric === 'records' ? inside.length : Number(numbersOf(inside, goal.tracker_field_id ?? '').reduce((all, number) => all + number, 0).toFixed(6))
  return { value, percent: Math.max(0, Math.min(100, Math.floor((value / goal.target) * 100))) }
}

export function searchRecords(records: TrackerRecord[], fields: TrackerField[], currency: string, { search, from, to, oldest }: { search: string; from: string; to: string; oldest: boolean }) {
  const word = search.trim().toLowerCase()
  const found = records.filter(
    ({ recorded_on, data }) => (!from || recorded_on >= from) && (!to || recorded_on <= to) && (!word || fields.some((field) => `${formatValue(field, data[field.id], currency)} ${data[field.id] ?? ''}`.toLowerCase().includes(word))),
  )
  return oldest ? found.reverse() : found
}
