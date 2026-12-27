import { isDateKey as isDate } from '../lib/format'

/** Read-only view of the data the classic app saves in this browser. */
export const CLASSIC_KEY = 'lifeos-data-v1'

export interface Item {
  id: string
  title: string
  detail: string
}
export interface Day {
  date: string
  gymDone: boolean
  calories: number
  protein: number
  water: number
  studyHours: number
  items: Record<'fitness' | 'food' | 'study', Item[]>
}
export interface Transaction {
  id: string
  date: string
  type: 'Expense' | 'Income'
  category: string
  amount: number
  note: string
}
export interface Task {
  id: string
  title: string
  due: string
  priority: string
  done: boolean
}
export interface Goals {
  calories: number
  protein: number
  water: number
  study: number
}
export interface ClassicData {
  days: Day[]
  transactions: Transaction[]
  tasks: Task[]
  goals: Goals
  monthlyBudget: number
}
export type ClassicResult = { status: 'empty' | 'unreadable' } | { status: 'ready'; data: ClassicData }

type Raw = Record<string, unknown>
const isRaw = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v)
const rows = (v: unknown): Raw[] => (Array.isArray(v) ? v.filter(isRaw) : [])
const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0)
const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
const positive = (v: unknown, fallback: number) => (num(v) > 0 ? num(v) : fallback)
const joined = (...parts: string[]) => parts.filter(Boolean).join(' · ')

/** Newer data holds a list per section; older data holds one item on the day itself. */
function toItems(day: Raw, list: string, describe: (raw: Raw) => Omit<Item, 'id'> | null): Item[] {
  const source = Array.isArray(day[list]) ? rows(day[list]) : [day]
  return source.flatMap((raw, index) => {
    const item = describe(raw)
    return item ? [{ ...item, id: `${list}-${String(day.date)}-${index}` }] : []
  })
}

function toDay(raw: Raw, date: string): Day {
  return {
    date,
    gymDone: raw.gymDone === true,
    calories: num(raw.calories),
    protein: num(raw.protein),
    water: num(raw.water),
    studyHours: num(raw.studyHours),
    items: {
      fitness: toItems(raw, 'workouts', (x) =>
        x.gymDone === true || text(x.workoutType) || text(x.gymNotes)
          ? { title: text(x.workoutType) || 'Workout', detail: joined(x.gymDone === true ? 'Completed' : 'Not completed', text(x.gymNotes)) }
          : null,
      ),
      food: toItems(raw, 'meals', (x) =>
        num(x.calories) || num(x.protein) || num(x.water) || text(x.foodNotes)
          ? { title: `${num(x.calories)} kcal`, detail: joined(`${num(x.protein)} g protein`, `${num(x.water)} L water`, text(x.foodNotes)) }
          : null,
      ),
      study: toItems(raw, 'studySessions', (x) =>
        num(x.studyHours) || text(x.subject) || text(x.studyNotes)
          ? { title: text(x.subject) || 'Study session', detail: joined(`${num(x.studyHours)} h`, text(x.studyNotes)) }
          : null,
      ),
    },
  }
}

export function parseClassic(saved: string | null): ClassicResult {
  if (!saved) return { status: 'empty' }
  let raw: unknown
  try {
    raw = JSON.parse(saved)
  } catch {
    return { status: 'unreadable' }
  }
  if (!isRaw(raw)) return { status: 'unreadable' }
  const goals = isRaw(raw.goals) ? raw.goals : {}
  const budget = num(raw.monthlyBudget)
  const data: ClassicData = {
    days: rows(raw.entries)
      .flatMap((entry) => (isDate(entry.date) ? [toDay(entry, entry.date)] : []))
      .sort((a, b) => a.date.localeCompare(b.date)),
    transactions: rows(raw.transactions).flatMap((t, index) =>
      isDate(t.date) && (t.type === 'Expense' || t.type === 'Income') && num(t.amount) > 0
        ? [{ id: `transaction-${index}`, date: t.date, type: t.type, category: text(t.category) || 'Other', amount: num(t.amount), note: text(t.note) }]
        : [],
    ),
    tasks: rows(raw.tasks).flatMap((t, index) =>
      text(t.title)
        ? [{ id: `task-${index}`, title: text(t.title), due: isDate(t.due) ? t.due : '', priority: text(t.priority) || 'Normal', done: t.done === true }]
        : [],
    ),
    goals: {
      calories: positive(goals.calories, 2800),
      protein: positive(goals.protein, 120),
      water: positive(goals.water, 2.5),
      study: positive(goals.study, 4),
    },
    monthlyBudget: raw.monthlyBudget === undefined ? 10000 : Math.max(0, budget),
  }
  const isEmpty = !data.days.length && !data.transactions.length && !data.tasks.length
  return isEmpty ? { status: 'empty' } : { status: 'ready', data }
}

export const percent = (value: number, goal: number) => Math.max(0, Math.min(100, Math.round((value / goal) * 100)))

const nutritionAverage = (day: Day, goals: Goals) =>
  (percent(day.calories, goals.calories) + percent(day.protein, goals.protein) + percent(day.water, goals.water)) / 3

export const nutritionScore = (day: Day, goals: Goals) => Math.round(nutritionAverage(day, goals))

/** The average of workout, nutrition and study. The classic app also counts research, so its score can differ. */
export const dayScore = (day: Day, goals: Goals) =>
  Math.round(((day.gymDone ? 100 : 0) + nutritionAverage(day, goals) + percent(day.studyHours, goals.study)) / 3)

export function monthTotals(data: ClassicData, month: string) {
  let income = 0
  let spent = 0
  for (const t of data.transactions) {
    if (!t.date.startsWith(month)) continue
    if (t.type === 'Income') income += t.amount
    else spent += t.amount
  }
  return { income, spent, net: income - spent }
}

/** Open tasks, earliest deadline first, tasks without a deadline last. */
export const openTasks = (data: ClassicData) =>
  data.tasks.filter((t) => !t.done).sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'))
