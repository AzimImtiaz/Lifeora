import { formatMonth } from '../lib/amounts'
import { formatDate, formatMoney, fromKey } from '../lib/format'
import type { Attendance, AttendanceStatus, Due, Schedule, Student } from './api'

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export const shortTime = (time: string | null) => time?.slice(0, 5) ?? ''

export interface ClassRow {
  key: string
  student: Student
  starts_at: string | null
  minutes?: number
  record?: Attendance
}

/** A class the student cancels still counts toward the fee; one the teacher cancels does not. */
export const STATUS_LABELS: Record<AttendanceStatus, string> = { present: 'Present', absent: 'Student cancelled', cancelled: 'I cancelled' }

/** What a fee is for: a month, or a round of classes. */
export const dueName = (due: Pick<Due, 'month' | 'due_on' | 'classes'>) => (due.classes ? `${due.classes} classes to ${formatDate(due.due_on ?? due.month)}` : formatMonth(due.month))
export const feeText = ({ monthly_fee, currency, fee_classes }: Pick<Student, 'monthly_fee' | 'currency' | 'fee_classes'>) =>
  monthly_fee && `${formatMoney(monthly_fee, currency)} ${fee_classes ? `for ${fee_classes} ${fee_classes === 1 ? 'class' : 'classes'}` : 'a month'}`

/** The planned classes first, then a line for every other active student, so a class can be ticked without a timetable. */
export function everyoneOn(day: string, students: Student[], schedules: Schedule[], records: Attendance[]): ClassRow[] {
  const rows = classesOn(day, students, schedules, records)
  const listed = new Set(rows.map((row) => row.student.id))
  const others = students.filter((student) => student.active && !listed.has(student.id) && !(student.joined_on && student.joined_on > day))
  const byTime = (row: ClassRow) => shortTime(row.starts_at) || '99'
  return [...rows, ...others.map((student) => ({ key: `${student.id} `, student, starts_at: null }))].sort((a, b) => byTime(a).localeCompare(byTime(b)) || a.student.name.localeCompare(b.student.name))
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
