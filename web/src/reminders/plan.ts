import type { SupabaseClient } from '@supabase/supabase-js'
import { agendaOf, type Modules } from '../dashboard/shared'
import { addDays } from '../lib/format'
import { createMoneyApi } from '../money/api'
import { withPayments } from '../money/shared'
import { createStudyApi } from '../study/api'
import { createTasksApi, type ReminderSettings as TaskSettings } from '../tasks/api'
import { remindersOf } from '../tasks/shared'
import { createTrackersApi } from '../trackers/api'
import { createTuitionApi } from '../tuition/api'
import type { ReminderSettings, Topic } from './settings'

/** So many days are planned ahead. Each time LIFEORA is opened, the plan starts again from that day. */
export const DAYS_AHEAD = 30

export interface Coming {
  modules: Modules
  taskSettings: TaskSettings
}

/** Loads only what the chosen topics need. */
export async function loadComing(client: SupabaseClient, userId: string, topics: Topic[], today: string): Promise<Coming> {
  const last = addDays(today, DAYS_AHEAD)
  const wants = (topic: Topic) => topics.includes(topic)
  const tasksApi = createTasksApi(client, userId)
  const [taskSettings, tasks, study, tuition, plans, bills, trackers] = await Promise.all([
    tasksApi.settings(),
    wants('tasks') ? tasksApi.due(last) : undefined,
    wants('study') ? readStudy(client, today, last) : undefined,
    wants('tuition') ? readTuition(client, today) : undefined,
    wants('fitness') ? client.from('workout_plans').select('id, name, weekdays').eq('archived', false).order('name') : undefined,
    wants('money') ? readBills(client) : undefined,
    wants('trackers') ? createTrackersApi(client).trackers() : undefined,
  ])
  if (plans?.error) throw new Error('unreachable')
  return {
    taskSettings,
    modules: {
      ...(tasks && { tasks: { due: tasks, latest: [] } }),
      ...(study && { study }),
      ...(tuition && { tuition }),
      ...(plans && { fitness: { plans: plans.data as { id: string; name: string; weekdays: number[] }[], week: [], latest: [], weight: null, weeklyTarget: null } }),
      ...(bills && { bills }),
      ...(trackers && { trackers: trackers.filter((tracker) => !tracker.archived) }),
    },
  }
}

async function readStudy(client: SupabaseClient, from: string, to: string): Promise<Modules['study']> {
  const api = createStudyApi(client)
  const [plans, exams, assignments] = await Promise.all([api.plans(from, to), api.exams(), api.assignments()])
  return { library: { subjects: [], chapters: [], topics: [], weekStartsOn: 0 }, totals: [], plans, exams, assignments, latest: [], since: from }
}
async function readTuition(client: SupabaseClient, today: string): Promise<Modules['tuition']> {
  const api = createTuitionApi(client)
  const [students, schedules, attendance] = await Promise.all([api.students(), api.schedules(), api.attendanceOn(today)])
  return { students, schedules, attendance, unpaid: [], payments: [] }
}
async function readBills(client: SupabaseClient): Promise<Modules['bills']> {
  const api = createMoneyApi(client)
  const [items, debts, payments] = await Promise.all([api.recurring(), api.debts(), api.debtPayments()])
  return { due: items.flatMap((item) => (item.active && item.next_due_on ? [{ ...item, next_due_on: item.next_due_on }] : [])), debts: withPayments(debts, payments).filter((debt) => debt.left > 0) }
}

const NAMES: [section: string, one: string, many: string][] = [
  ['study', 'study item', 'study items'],
  ['tuition', 'class', 'classes'],
  ['fitness', 'workout', 'workouts'],
  ['money', 'payment', 'payments'],
  ['trackers', 'tracker', 'trackers'],
]

/** What to say on one day. Numbers only, because a locked screen shows it to everyone. */
export function textFor({ modules, taskSettings }: Coming, day: string, today: string): string {
  const { study, tuition } = modules
  const open = agendaOf(
    {
      ...modules,
      ...(study && { study: { ...study, plans: study.plans.filter((plan) => plan.planned_on === day) } }),
      // Attendance was read for today only.
      ...(tuition && { tuition: { ...tuition, attendance: day === today ? tuition.attendance : [] } }),
    },
    day,
  ).filter((item) => !item.done)
  // Nobody can finish a task without opening LIFEORA, and that makes a new plan. So what is open now is overdue later.
  const tasks = remindersOf(modules.tasks?.due ?? [], taskSettings, day)
  const count = (number: number, one: string, many: string) => (number ? [`${number} ${number === 1 ? one : many}`] : [])
  return [
    ...count(tasks.today, 'task due', 'tasks due'),
    ...count(tasks.overdue, 'overdue task', 'overdue tasks'),
    ...NAMES.flatMap(([section, one, many]) => count(open.filter((item) => item.to.split('/')[1] === section).length, one, many)),
  ].join(', ')
}

export interface Planned {
  day: string
  body: string
}

/** The coming reminders. `skipToday` when today's was already sent, or its time has passed. */
export function planReminders(coming: Coming, settings: ReminderSettings, today: string, skipToday: boolean): Planned[] {
  const days = Array.from({ length: DAYS_AHEAD }, (_, index) => addDays(today, index)).slice(skipToday ? 1 : 0)
  return days.flatMap((day) => {
    const body = textFor(coming, day, today)
    return body ? [{ day, body: `Today: ${body}.` }] : settings.always ? [{ day, body: 'Nothing is planned for today. Open LIFEORA to plan your day.' }] : []
  })
}
