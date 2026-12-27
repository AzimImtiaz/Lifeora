import { addDays, formatDate } from '../lib/format'
import type { Due, Milestone, Priority, Project, ProjectStatus, ReminderSettings, Subtask, Task, TaskStatus } from './api'

export const STATUSES: Record<TaskStatus, string> = { todo: 'To Do', in_progress: 'In Progress', done: 'Completed' }
export const PRIORITIES: Record<Priority, string> = { urgent: 'Urgent', high: 'High', normal: 'Medium', low: 'Low' }
export const PROJECT_STATUSES: Record<ProjectStatus, string> = { active: 'Active', paused: 'Paused', done: 'Completed', archived: 'Archived' }
export const SHOWN = { all: 'All', today: 'Today', upcoming: 'Upcoming', overdue: 'Overdue', done: 'Completed' }
export type Shown = keyof typeof SHOWN
export const SORTS = { due: 'Due date', priority: 'Priority', newest: 'Newest first' }
export type Sort = keyof typeof SORTS

export interface TaskData {
  tasks: Task[]
  subtasks: Subtask[]
  projects: Project[]
  milestones: Milestone[]
  settings: ReminderSettings
  weekStartsOn: number
}
export interface Filters {
  search: string
  project: string
  priority: string
  category: string
  tag: string
}
export const NO_FILTERS: Filters = { search: '', project: '', priority: '', category: '', tag: '' }

export const isOverdue = (item: { status: string; due_on: string | null }, today: string) => item.status !== 'done' && item.due_on !== null && item.due_on < today

/** Today covers what is due or starts today. Upcoming covers what is due or starts later. */
export function belongs(task: Task, shown: Shown, today: string): boolean {
  if (shown === 'all') return true
  if (shown === 'done') return task.status === 'done'
  if (task.status === 'done') return false
  if (shown === 'overdue') return isOverdue(task, today)
  if (shown === 'today') return task.due_on === today || task.start_on === today
  return (task.due_on ?? '') > today || (task.start_on ?? '') > today
}

export function matches(task: Task, filters: Filters, projects: Project[]): boolean {
  const project = projects.find((item) => item.id === task.project_id)
  const words = [task.title, task.notes, task.category, project?.name, ...task.tags].join(' ').toLowerCase()
  return (
    words.includes(filters.search.trim().toLowerCase()) &&
    (!filters.project || (filters.project === 'none' ? !task.project_id : task.project_id === filters.project)) &&
    (!filters.priority || task.priority === filters.priority) &&
    (!filters.category || task.category === filters.category) &&
    (!filters.tag || task.tags.includes(filters.tag))
  )
}

const RANK = Object.keys(PRIORITIES)
const byDue = (a: Task, b: Task) => (a.due_on ?? '9999').localeCompare(b.due_on ?? '9999')
const byPriority = (a: Task, b: Task) => RANK.indexOf(a.priority) - RANK.indexOf(b.priority)
/** Open tasks first. Completed ones follow, latest first. */
export function sortTasks(tasks: Task[], sort: Sort): Task[] {
  const order = {
    due: (a: Task, b: Task) => byDue(a, b) || byPriority(a, b),
    priority: (a: Task, b: Task) => byPriority(a, b) || byDue(a, b),
    newest: (a: Task, b: Task) => b.created_at.localeCompare(a.created_at),
  }[sort]
  return [
    ...tasks.filter((task) => task.status !== 'done').sort(order),
    ...tasks.filter((task) => task.status === 'done').sort((a, b) => (b.completed_on ?? '').localeCompare(a.completed_on ?? '')),
  ]
}

export function dueText(task: Pick<Task, 'status' | 'due_on' | 'start_on' | 'completed_on'>, today: string): string {
  if (task.status === 'done') return task.completed_on ? `Completed ${formatDate(task.completed_on)}` : 'Completed'
  if (!task.due_on) return task.start_on && task.start_on > today ? `Starts ${formatDate(task.start_on)}` : 'No due date'
  if (task.due_on < today) return `Overdue, was due ${formatDate(task.due_on)}`
  return `Due ${task.due_on === today ? 'today' : task.due_on === addDays(today, 1) ? 'tomorrow' : formatDate(task.due_on)}`
}

export const statusChange = (status: TaskStatus, today: string) => ({ status, completed_on: status === 'done' ? today : null })

export function parseTags(text: string): string[] {
  const tags = new Map<string, string>()
  for (const part of text.split(',')) {
    const tag = part.trim().replace(/^#+/, '').trim()
    if (tag && !tags.has(tag.toLowerCase())) tags.set(tag.toLowerCase(), tag)
  }
  return [...tags.values()]
}

export function progressOf(tasks: Task[]) {
  const done = tasks.filter((task) => task.status === 'done').length
  return { total: tasks.length, done, percent: tasks.length ? Math.round((done / tasks.length) * 100) : 0 }
}

export interface Reminders {
  overdue: number
  today: number
  soon: number
  total: number
}
export function remindersOf(tasks: Due[], settings: ReminderSettings, today: string): Reminders {
  const until = addDays(today, settings.remind_days_before)
  const open = tasks.filter((task) => task.status !== 'done' && task.due_on !== null)
  const count = (test: (due: string) => boolean) => open.filter((task) => test(task.due_on ?? '')).length
  const overdue = settings.remind_overdue ? count((due) => due < today) : 0
  const dueToday = count((due) => due === today)
  const soon = count((due) => due > today && due <= until)
  return { overdue, today: dueToday, soon, total: overdue + dueToday + soon }
}
export const reminderText = ({ overdue, today, soon }: Reminders) =>
  [overdue && `${overdue} overdue`, today && `${today} due today`, soon && `${soon} due soon`].filter(Boolean).join(', ')

/** Every value in use, for filters and suggestions. */
export const categoriesOf = (tasks: Task[]) => [...new Set(tasks.flatMap((task) => task.category ?? []))].sort()
export const tagsOf = (tasks: Task[]) => [...new Set(tasks.flatMap((task) => task.tags))].sort()
