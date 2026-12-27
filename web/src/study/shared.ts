import { sum } from '../lib/amounts'
import type { Chapter, DayTotal, Plan, Priority, Session, Status, Subject, Topic } from './api'

export const STATUSES: Record<Status, string> = { not_started: 'Not Started', in_progress: 'In Progress', done: 'Completed' }
export const PRIORITIES: Record<Priority, string> = { high: 'High', medium: 'Medium', low: 'Low' }

export interface Library {
  subjects: Subject[]
  chapters: Chapter[]
  topics: Topic[]
  weekStartsOn: number
}

/** Percent of units done. A topic is one unit, and so is a chapter without topics. */
export function progressOf(rows: { units: number; units_done: number }[]) {
  const units = rows.reduce((total, row) => total + row.units, 0)
  const done = rows.reduce((total, row) => total + row.units_done, 0)
  return { units, done, percent: units ? Math.round((done / units) * 100) : 0 }
}

export const planTitle = (plan: Plan, { subjects, chapters }: Library) =>
  plan.title ?? chapters.find((c) => c.id === plan.chapter_id)?.title ?? subjects.find((s) => s.id === plan.subject_id)?.name ?? 'Study session'
export const sessionTitle = (session: Session) => [session.subject_name ?? 'General study', session.chapter_title].filter(Boolean).join(': ')
export const timeRange = (plan: Plan) => (plan.starts_at && plan.ends_at ? `${plan.starts_at.slice(0, 5)} to ${plan.ends_at.slice(0, 5)}` : 'Any time')

export const totalOf = (rows: DayTotal[], key: 'studied' | 'planned') => sum(rows.map((row) => row[key]))

/** Runs of days with study. A streak is still alive when today has none yet. */
export function streaks(days: string[], studied: Set<string>) {
  let run = 0
  let longest = 0
  let current = 0
  days.forEach((day, index) => {
    const last = index === days.length - 1
    if (studied.has(day)) run += 1
    else if (!last) run = 0
    if (last) current = run
    longest = Math.max(longest, run)
  })
  return { current, longest }
}
