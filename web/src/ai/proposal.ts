import type { SupabaseClient } from '@supabase/supabase-js'
import { addDays, dateKey } from '../lib/format'
import { UserError } from '../lib/useRemote'
import { createStudyApi, type PlanInput } from '../study/api'
import { createTasksApi, type TaskInput } from '../tasks/api'

/** What the AI suggests, after checking. Nothing is saved until the person adds it. */
export interface Proposed {
  kind: 'task' | 'plan'
  wanted: boolean
  title: string
  /** Empty for a task without a date. */
  day: string
  /** For plans; empty when no time was given. */
  time: string
  minutes: number
  subject: string
  priority: 'low' | 'normal' | 'high'
}

const MOST = 30
const isDay = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && dateKey(new Date(`${value}T12:00`)) === value
const line = (value: unknown) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, 200) : '')

export const proposalPrompt = (now = new Date()) => `Today is ${dateKey(now)}, ${now.toLocaleDateString('en-GB', { weekday: 'long' })}. Turn the plan in this conversation into entries.`

/** Never trusts the answer: whatever does not fit an entry is left out or made plain. */
export function readProposal(text: string, today = dateKey(new Date())): Proposed[] {
  let found: { tasks?: unknown; study_plans?: unknown }
  try {
    found = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, '')) as typeof found
  } catch {
    throw new UserError('The AI did not give a usable list. Try again, or ask for a shorter plan first.')
  }
  const list = (value: unknown) => (Array.isArray(value) ? value.filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null) : [])
  const near = (value: unknown) => (isDay(value) && value >= today && value <= addDays(today, 730) ? value : '')
  const common = (item: Record<string, unknown>): Pick<Proposed, 'wanted' | 'title' | 'priority'> => ({ wanted: true, title: line(item.title), priority: item.priority === 'high' || item.priority === 'low' ? item.priority : 'normal' })
  const tasks = list(found?.tasks).map((item): Proposed => ({ ...common(item), kind: 'task', day: near(item.due_on), time: '', minutes: 0, subject: '' }))
  const plans = list(found?.study_plans).map((item): Proposed => {
    const minutes = Math.round(Number(item.minutes))
    return {
      ...common(item),
      kind: 'plan',
      day: near(item.planned_on) || today,
      time: typeof item.starts_at === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(item.starts_at) ? item.starts_at : '',
      minutes: minutes >= 1 && minutes <= 1440 ? minutes : 60,
      subject: line(item.subject),
    }
  })
  return [...tasks, ...plans].filter((item) => item.title).slice(0, MOST)
}

const clock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`

/** The end of a plan. Without one on the same day, the plan has a length but no time. */
function times(time: string, minutes: number) {
  const [hour = 0, minute = 0] = time.split(':').map(Number)
  const end = hour * 60 + minute + minutes
  return time && end < 1440 ? { starts_at: time, ends_at: clock(end) } : { starts_at: null, ends_at: null }
}

/** Saves through the same functions as entries typed by hand. */
export async function addTasks(client: SupabaseClient, userId: string, items: Proposed[]) {
  const rows = items.map(({ title, day, priority }): TaskInput => ({ title, notes: '', project_id: null, category: null, tags: [], priority, status: 'todo', start_on: null, due_on: day || null, completed_on: null }))
  await createTasksApi(client, userId).addTasks(rows)
}
export async function addPlans(client: SupabaseClient, items: Proposed[]) {
  const api = createStudyApi(client)
  // Compared here, so that the names of subjects never go to the AI. Without a connection the plan is saved without one.
  const subjects = items.some((item) => item.subject) ? await api.subjects().catch(() => []) : []
  const same = (a: string, b: string | null) => a.toLowerCase() === (b ?? '').trim().toLowerCase()
  await api.addPlans(
    items.map(({ title, day, time, minutes, subject, priority }): PlanInput & { series_id: null } => {
      const known = subject ? subjects.find((one) => !one.archived && (same(subject, one.name) || same(subject, one.code))) : undefined
      return { title, subject_id: known?.id ?? null, chapter_id: null, exam_id: null, planned_on: day, ...times(time, minutes), minutes, priority: priority === 'normal' ? 'medium' : priority, notes: '', series_id: null }
    }),
  )
}
