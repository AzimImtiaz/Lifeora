import type { Attendance, Due, Student } from './api'

export interface ClassMonth {
  /** 1 for the oldest one. */
  number: number
  /** In order of time, with the place of each class that was held in the month. */
  records: (Attendance & { place?: number })[]
  /** Classes that count, but have no entry of their own. */
  undated: number
  taken: number
  state: 'running' | 'complete' | 'earlier'
  due?: Due
}

/**
 * The attendance of a student who pays for a number of classes, in months of that many classes, newest first.
 * It counts the same way as the database does for the fees.
 */
export function classMonths(student: Pick<Student, 'fee_classes' | 'count_from' | 'classes_before' | 'earlier_months'>, attendance: Attendance[], dues: Due[]): ClassMonth[] {
  const { fee_classes: size, count_from: from } = student
  if (!size || !from) return []
  const inOrder = [...attendance].sort((a, b) => a.class_on.localeCompare(b.class_on) || (a.starts_at ?? '99').localeCompare(b.starts_at ?? '99') || a.id.localeCompare(b.id))
  const months: ClassMonth[] = []
  const open = (state: ClassMonth['state'], undated = 0) => {
    const month: ClassMonth = { number: months.length + 1, records: [], undated, taken: undated, state }
    months.push(month)
    return month
  }
  const put = (month: ClassMonth, record: Attendance) => month.records.push(record.status !== 'cancelled' ? { ...record, place: ++month.taken } : record)

  const starts = student.earlier_months.filter((day) => day < from).sort()
  let month: ClassMonth | undefined
  let start: string | undefined
  for (const record of inOrder.filter(({ class_on }) => class_on < from)) {
    const its = starts.findLast((day) => day <= record.class_on)
    if (!month || (starts.length ? its !== start : record.status !== 'cancelled' && month.taken >= size)) month = open('earlier')
    start = its
    put(month, record)
  }

  // These were complete, so what has no entry was a class without a date.
  if (starts.length) for (const past of months) past.undated = Math.max(0, size - past.taken)

  const fees = dues.filter((due) => due.round > 0 && due.due_on && due.due_on >= from).sort((a, b) => a.round - b.round)
  let current = open('running', student.classes_before)
  for (const record of inOrder.filter(({ class_on }) => class_on >= from)) {
    if (current.state === 'complete') current = open('running')
    put(current, record)
    if (record.status === 'cancelled' || current.taken < size) continue
    current.state = 'complete'
    current.due = fees.shift()
  }
  // The next month is there as soon as one is complete, with nothing in it yet.
  if (current.state === 'complete') open('running')
  return months.reverse()
}
export const monthName = ({ number }: ClassMonth) => `Month ${String(number).padStart(2, '0')}`
