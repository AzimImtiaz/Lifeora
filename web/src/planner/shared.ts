import { addDays, formatDate } from '../lib/format'
import { monthGrid, rangeOf, type Span } from '../lib/period'

export const VIEWS = { week: 'Week', month: 'Month', quarter: 'Quarter', year: 'Year' }
export type View = keyof typeof VIEWS & Span

export interface Range {
  from: string
  to: string
}
export interface PlannerGoal {
  id: string
  title: string
  /** The kind of period it was set for. */
  view: View
  starts_on: string
  ends_on: string
  done: boolean
}
/** Something with a date from another part of LIFEORA. */
export interface Dated {
  id: string
  kind: 'task' | 'study' | 'class' | 'exam' | 'assignment' | 'project' | 'payment'
  day: string
  title: string
  detail: string
  to: string
  /** HH:MM, or empty for any time of the day. */
  time: string
  done: boolean
}

/** What a period is made of. A week is made of days, which are shown in full. */
export const PARTS: Record<View, View | null> = { week: null, month: 'week', quarter: 'month', year: 'quarter' }

/** The shorter periods within a longer one. A week at the edge of a month belongs to both. */
export function partsOf(view: View, day: string, weekStartsOn: number): Range[] {
  const part = PARTS[view]
  if (!part) return []
  const whole = view === 'month' ? monthGrid(day, weekStartsOn) : rangeOf(view, day, weekStartsOn)
  const parts = []
  for (let next = rangeOf(part, whole.from, weekStartsOn); next.from <= whole.to; next = rangeOf(part, addDays(next.to, 1), weekStartsOn)) parts.push(next)
  return parts
}
export const partTitle = (view: View, { from, to }: Range) =>
  view === 'week'
    ? `${formatDate(from, { day: 'numeric', month: 'short' })} to ${formatDate(to, { day: 'numeric', month: 'short' })}`
    : view === 'month'
      ? formatDate(from, { month: 'long' })
      : `${formatDate(from, { month: 'long' })} to ${formatDate(to, { month: 'long' })}`

export const goalsOf = (goals: PlannerGoal[], view: View, { from, to }: Range) => goals.filter((goal) => goal.view === view && goal.starts_on >= from && goal.starts_on <= to)
export const datedIn = (items: Dated[], { from, to }: Range) => items.filter((item) => item.day >= from && item.day <= to)

const COUNTED: [kinds: Dated['kind'][], one: string, many: string][] = [
  [['task'], 'task', 'tasks'],
  [['exam'], 'exam', 'exams'],
  [['assignment'], 'assignment', 'assignments'],
  [['project'], 'project date', 'project dates'],
]
/** One line about a shorter period, such as "1 of 3 goals done, 4 tasks, 1 exam". */
export function summaryOf(goals: PlannerGoal[], items: Dated[]): string {
  const parts = COUNTED.flatMap(([kinds, one, many]) => {
    const number = items.filter((item) => kinds.includes(item.kind)).length
    return number ? [`${number} ${number === 1 ? one : many}`] : []
  })
  if (goals.length) parts.unshift(`${goals.filter((goal) => goal.done).length} of ${goals.length} ${goals.length === 1 ? 'goal' : 'goals'} done`)
  return parts.join(', ') || 'Nothing planned yet'
}
