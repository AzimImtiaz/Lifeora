import { ClipboardList, GraduationCap, type LucideIcon } from 'lucide-react'
import { byMeal, mealName } from '../food/shared'
import { formatDate, formatMinutes, formatMoney, fromKey, localDay, localTime } from '../lib/format'
import { MODULES, type LogRecord, type Module } from '../modules'
import { planTitle, sessionTitle } from '../study/shared'
import { nextOn } from '../trackers/shared'
import { classesOn, shortTime } from '../tuition/shared'
import type { Loaded } from './api'

/** What has loaded so far. A module that is missing is still loading or could not be read. */
export interface Modules {
  study?: Loaded<'study'>
  money?: Loaded<'money'>
  tasks?: Loaded<'tasks'>
  fitness?: Loaded<'fitness'>
  food?: Loaded<'food'>
  tuition?: Loaded<'tuition'>
  bills?: Loaded<'bills'>
  trackers?: Loaded<'trackers'>
}

const iconOf = (id: Module['id']) => MODULES.find((module) => module.id === id)?.icon ?? GraduationCap
export interface AgendaItem {
  id: string
  icon: LucideIcon
  title: string
  detail: string
  to: string
  /** HH:MM, or empty for any time of the day. */
  time: string
  done: boolean
}
const ATTENDANCE = { present: 'Class, present', absent: 'Class, cancelled by the student', cancelled: 'Class, cancelled' }

/** Everything that is planned or due on one day, in order of time. */
export function agendaOf({ study, tasks, fitness, food, tuition, bills, trackers }: Modules, today: string): AgendaItem[] {
  const items: AgendaItem[] = []
  if (study) {
    const add = (item: Omit<AgendaItem, 'icon'>) => items.push({ ...item, icon: iconOf('study') })
    for (const plan of study.plans) add({ id: plan.id, title: planTitle(plan, study.library), detail: `Study plan, ${formatMinutes(plan.minutes)}`, to: '/study/planner', time: shortTime(plan.starts_at), done: plan.done })
    for (const exam of study.exams) if (localDay(exam.exam_at) === today) add({ id: exam.id, title: exam.title, detail: 'Exam', to: '/study/exams', time: localTime(exam.exam_at), done: false })
    for (const item of study.assignments) if (item.due_at && item.status !== 'done' && localDay(item.due_at) === today) add({ id: item.id, title: item.title, detail: 'Assignment due', to: '/study/exams', time: localTime(item.due_at), done: false })
  }
  for (const { key, student, starts_at, record } of tuition ? classesOn(today, tuition.students, tuition.schedules, tuition.attendance) : [])
    items.push({ id: key, icon: GraduationCap, title: student.name, detail: record ? ATTENDANCE[record.status] : 'Class', to: '/tuition/attendance', time: shortTime(starts_at), done: Boolean(record) })
  for (const task of tasks?.due ?? []) if (task.due_on === today) items.push({ id: task.id, icon: iconOf('tasks'), title: task.title, detail: 'Task due', to: `/tasks/item/${task.id}`, time: '', done: false })
  for (const plan of fitness?.plans ?? []) {
    if (!plan.weekdays.includes(fromKey(today).getDay())) continue
    const done = fitness?.week.find((workout) => workout.performed_on === today && workout.plan_id === plan.id)
    items.push({ id: plan.id, icon: iconOf('fitness'), title: plan.name, detail: 'Planned workout', to: done ? `/fitness/workouts/${done.id}` : `/fitness/log?plan=${plan.id}`, time: '', done: Boolean(done) })
  }
  for (const { meal, rows } of byMeal(food?.planned ?? []))
    if (rows.length) items.push({ id: `meal ${meal}`, icon: iconOf('food'), title: rows.map((row) => row.name ?? 'Meal').join(', '), detail: `Planned meal, ${mealName(meal).toLowerCase()}`, to: '/food', time: '', done: rows.every((row) => row.eaten_id) })
  for (const item of bills?.due ?? [])
    if (item.next_due_on <= today) items.push({ id: item.id, icon: iconOf('money'), title: item.name, detail: `${item.type === 'income' ? 'Income' : 'Payment'} due, ${formatMoney(item.amount, item.currency)}`, to: '/money/recurring', time: '', done: false })
  for (const debt of bills?.debts ?? [])
    if (debt.due_on === today) items.push({ id: debt.id, icon: iconOf('money'), title: debt.person, detail: `Debt due, ${formatMoney(debt.left, debt.currency)}`, to: '/money/debts', time: '', done: false })
  for (const tracker of trackers ?? []) {
    const done = tracker.last_on === today
    if (done || nextOn(tracker, today) <= today) items.push({ id: tracker.id, icon: ClipboardList, title: tracker.name, detail: 'Tracker', to: `/trackers/${tracker.id}`, time: '', done })
  }
  return items.sort((a, b) => (a.time || '99').localeCompare(b.time || '99'))
}

/** The latest entries of every module together. Within a day the modules take turns, so many meals cannot hide the rest. */
export function activityOf({ study, money, tasks, fitness, food }: Modules, limit = 6): (LogRecord & { icon: LucideIcon })[] {
  const from = (id: Module['id'], records: LogRecord[]) =>
    records.map((record, index) => ({ record: { ...record, icon: iconOf(id) }, turn: index - records.findIndex((other) => other.date === record.date) }))
  return [
    ...from('study', (study?.latest ?? []).map((row) => ({ id: row.id, date: row.studied_on, title: sessionTitle(row), detail: `Studied ${formatMinutes(row.minutes)}` }))),
    ...from('money', (money?.latest ?? []).map((row) => ({ id: row.id, date: row.occurred_on, title: row.notes || row.category_name || 'No category', detail: `${row.type === 'income' ? 'Income' : 'Expense'}, ${formatMoney(row.amount, row.currency)}` }))),
    ...from('fitness', (fitness?.latest ?? []).map((row) => ({ id: row.id, date: row.performed_on, title: row.name, detail: ['Workout', row.minutes && formatMinutes(row.minutes)].filter(Boolean).join(', ') }))),
    ...from('tasks', (tasks?.latest ?? []).map((row) => ({ id: row.id, date: row.completed_on, title: row.title, detail: 'Task completed' }))),
    ...from('food', (food?.latest ?? []).map((row) => ({ id: row.id, date: row.eaten_on, title: row.name ?? 'Meal', detail: mealName(row.meal_type) }))),
  ]
    .sort((a, b) => b.record.date.localeCompare(a.record.date) || a.turn - b.turn)
    .slice(0, limit)
    .map(({ record }) => record)
}

export const shortDay = (day: string) => formatDate(day, { weekday: 'short', day: 'numeric' })
