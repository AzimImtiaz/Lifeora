import { expect, it } from 'vitest'
import type { Attendance, AttendanceStatus, Due } from './api'
import { classMonths, monthName } from './months'

const on = (days: string, status: AttendanceStatus = 'present'): Attendance[] => days.split(' ').map((day) => ({ id: day + status, student_id: 's', class_on: `2026-${day}`, starts_at: null, status }))
const due = (round: number, due_on: string, outstanding: number): Due => ({ id: String(round), student_id: 's', month: `${due_on.slice(0, 7)}-01`, due_on, amount: 900, paid: 900 - outstanding, outstanding, round, classes: 3 })
const student = { fee_classes: 3, count_from: '2026-05-01', classes_before: 0, earlier_months: [] as string[] }
const show = (months: ReturnType<typeof classMonths>) => months.map((month) => `${monthName(month)} ${month.state} ${month.taken}: ${month.records.map((r) => `${r.place ?? '-'}=${r.class_on.slice(5)}`).join(' ')}${month.due ? ` (${month.due.outstanding})` : ''}`)

it('makes a month of every so many classes, with its fee, and starts the next one', () => {
  const attendance = [...on('05-09 05-02 05-04 05-06 05-08 05-11'), ...on('05-05', 'cancelled')]
  expect(show(classMonths(student, attendance, [due(2, '2026-05-11', 900), due(1, '2026-05-06', 0)]))).toEqual([
    'Month 03 running 0: ',
    'Month 02 complete 3: 1=05-08 2=05-09 3=05-11 (900)',
    'Month 01 complete 3: 1=05-02 2=05-04 -=05-05 3=05-06 (0)',
  ])
})

it('starts the count at the classes without a date', () => {
  expect(show(classMonths({ ...student, classes_before: 1 }, on('05-02 05-04 05-06'), []))).toEqual(['Month 02 running 1: 1=05-06', 'Month 01 complete 3: 2=05-02 3=05-04'])
})

it('keeps earlier months as they were, even with fewer entries, and counts them when their days are not known', () => {
  const attendance = on('03-02 03-04 04-01 04-03 04-05 05-02')
  expect(show(classMonths({ ...student, earlier_months: ['2026-04-01', '2026-03-02'] }, attendance, []))).toEqual(['Month 03 running 1: 1=05-02', 'Month 02 earlier 3: 1=04-01 2=04-03 3=04-05', 'Month 01 earlier 2: 1=03-02 2=03-04'])
  expect(classMonths({ ...student, earlier_months: ['2026-04-01', '2026-03-02'] }, attendance, []).map((month) => month.undated)).toEqual([0, 0, 1])
  expect(show(classMonths(student, attendance, [])).slice(1)).toEqual(['Month 02 earlier 2: 1=04-03 2=04-05', 'Month 01 earlier 3: 1=03-02 2=03-04 3=04-01'])
})

it('has nothing for a monthly fee', () => expect(classMonths({ ...student, fee_classes: null }, on('05-02'), [])).toEqual([]))

it('counts a class the student cancelled', () => expect(show(classMonths(student, [...on('05-02 05-06'), ...on('05-04', 'absent')], []))[1]).toBe('Month 01 complete 3: 1=05-02 2=05-04 3=05-06'))
