import { fromKey } from '../lib/format'
import type { Attendance, Schedule, Student } from './api'

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export const shortTime = (time: string | null) => time?.slice(0, 5) ?? ''

export interface ClassRow {
  key: string
  student: Student
  starts_at: string | null
  minutes?: number
  record?: Attendance
}

/** The day's planned classes, plus anything recorded outside the current schedule. */
export function classesOn(day: string, students: Student[], schedules: Schedule[], records: Attendance[]): ClassRow[] {
  const byId = new Map(students.map((student) => [student.id, student]))
  const keyOf = (student: string, time: string | null) => `${student} ${shortTime(time)}`
  const rows = new Map<string, ClassRow>()
  for (const { student_id, starts_at, minutes, weekday } of schedules) {
    const student = byId.get(student_id)
    if (!student?.active || weekday !== fromKey(day).getDay() || (student.joined_on && student.joined_on > day)) continue
    rows.set(keyOf(student_id, starts_at), { key: keyOf(student_id, starts_at), student, starts_at, minutes })
  }
  for (const record of records) {
    const student = byId.get(record.student_id)
    const key = keyOf(record.student_id, record.starts_at)
    if (student) rows.set(key, { key, student, starts_at: record.starts_at, ...rows.get(key), record })
  }
  return [...rows.values()].sort((a, b) => shortTime(a.starts_at).localeCompare(shortTime(b.starts_at)) || a.student.name.localeCompare(b.student.name))
}
