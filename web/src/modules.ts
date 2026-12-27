import { BookOpen, Dumbbell, ListTodo, Utensils, Wallet, type LucideIcon } from 'lucide-react'
import { type ClassicData, type Item } from './data/classic'
import { formatDate, formatMoney } from './lib/format'

export interface LogRecord extends Item {
  date: string
}
export interface Module {
  id: 'study' | 'money' | 'fitness' | 'tasks' | 'food'
  label: string
  icon: LucideIcon
  summary: string
  /** Newest first. */
  records: (data: ClassicData) => LogRecord[]
}

const fromDays = (section: 'fitness' | 'food' | 'study') => (data: ClassicData) =>
  data.days.flatMap((day) => day.items[section].map((item) => ({ ...item, date: day.date }))).reverse()

export const MODULES: Module[] = [
  { id: 'study', label: 'Study', icon: BookOpen, summary: 'Subjects, focused hours and revision notes.', records: fromDays('study') },
  {
    id: 'money',
    label: 'Money',
    icon: Wallet,
    summary: 'Income, expenses and budgets.',
    records: (data) =>
      data.transactions
        .map((t) => ({
          id: t.id,
          date: t.date,
          title: t.note || t.category,
          detail: `${t.type === 'Income' ? 'Income' : 'Expense'} · ${t.category} · ${formatMoney(t.amount)}`,
        }))
        .reverse()
        .sort((a, b) => b.date.localeCompare(a.date)),
  },
  { id: 'fitness', label: 'Fitness', icon: Dumbbell, summary: 'Workouts, sets, reps and weights.', records: fromDays('fitness') },
  {
    id: 'tasks',
    label: 'Tasks',
    icon: ListTodo,
    summary: 'Personal tasks, priorities and deadlines.',
    records: (data) =>
      [...data.tasks]
        .sort((a, b) => Number(a.done) - Number(b.done) || (a.due || '9999').localeCompare(b.due || '9999'))
        .map((t) => ({
          id: t.id,
          date: t.due,
          title: t.title,
          detail: `${t.done ? 'Completed' : 'Open'} · ${t.priority} priority${t.due ? ` · Due ${formatDate(t.due)}` : ''}`,
        })),
  },
  { id: 'food', label: 'Food', icon: Utensils, summary: 'Meals, calories, protein and water.', records: fromDays('food') },
]
