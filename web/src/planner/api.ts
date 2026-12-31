import type { SupabaseClient } from '@supabase/supabase-js'
import { all, check } from '../lib/database'
import { formatMinutes, formatMoney, localDay, localTime } from '../lib/format'
import { daysBetween } from '../lib/period'
import { loadProfile } from '../lib/profile'
import { createMoneyApi } from '../money/api'
import { withPayments } from '../money/shared'
import { createStudyApi } from '../study/api'
import { planTitle } from '../study/shared'
import { createTasksApi } from '../tasks/api'
import type { Attendance } from '../tuition/api'
import { isShown } from '../sections'
import { createTuitionApi } from '../tuition/api'
import { classesOn, shortTime } from '../tuition/shared'
import { VIEWS, type Dated, type PlannerGoal, type View } from './shared'

/** Goals of the planner are ordinary goals without a number to reach. This name in `metric` tells them from the others. */
const metricOf = (view: View) => `plan_${view}`
const METRICS = (Object.keys(VIEWS) as View[]).map(metricOf)
const GOAL = 'id, title, metric, starts_on, ends_on, status'
interface GoalRow extends Omit<PlannerGoal, 'view' | 'done'> {
  metric: string
  status: string
}
interface TaskRow {
  id: string
  title: string
  status: string
  due_on: string
}

/** All reads and writes for the planner. The database limits every one of them to the signed-in user. */
export function createPlannerApi(client: SupabaseClient, userId: string) {
  const goals = () => client.from('goals')
  const tasks = createTasksApi(client, userId)
  const study = createStudyApi(client)
  const money = createMoneyApi(client)
  const tuition = createTuitionApi(client)
  return {
    weekStartsOn: async () => (await loadProfile(client, userId)).week_starts_on,

    /** The goals of every kind of period that start within these days. */
    goals: async (first: string, last: string): Promise<PlannerGoal[]> =>
      (await all<GoalRow>((from, to) => goals().select(GOAL).eq('module', 'general').in('metric', METRICS).gte('starts_on', first).lte('starts_on', last).neq('status', 'archived').order('created_at').order('id').range(from, to))).map(
        ({ metric, status, ...goal }) => ({ ...goal, view: metric.slice('plan_'.length) as View, done: status === 'achieved' }),
      ),
    addGoal: async (view: View, title: string, { from, to }: { from: string; to: string }) => void check(await goals().insert({ title, module: 'general', metric: metricOf(view), target: 1, period: 'once', starts_on: from, ends_on: to })),
    renameGoal: async (id: string, title: string) => void check(await goals().update({ title }).eq('id', id)),
    finishGoal: async (id: string, done: boolean) =>
      void check(
        await goals()
          .update({ status: done ? 'achieved' : 'active' })
          .eq('id', id),
      ),
    moveGoals: async (ids: string[], { from, to }: { from: string; to: string }) => void check(await goals().update({ starts_on: from, ends_on: to }).in('id', ids)),
    removeGoal: async (id: string) => void check(await goals().delete().eq('id', id)),

    addTask: (title: string, due_on: string) => tasks.addTask({ title, due_on, notes: '', project_id: null, category: null, tags: [], priority: 'normal', status: 'todo', start_on: null, completed_on: null }),
    finishTask: (id: string, today: string | null) => tasks.updateTask(id, { status: today ? 'done' : 'todo', completed_on: today }),

    /** Everything with a date in the other parts of LIFEORA. Study plans and classes only on request, as there are many. */
    dated: async (first: string, last: string, detailed: boolean): Promise<Dated[]> => {
      const within = (day: string | null | undefined): day is string => Boolean(day && day >= first && day <= last)
      const [due, projects, milestones, exams, assignments, recurring, debts, payments, timetable] = await Promise.all([
        all<TaskRow>((from, to) => client.from('tasks').select('id, title, status, due_on').gte('due_on', first).lte('due_on', last).order('due_on').order('created_at').order('id').range(from, to)),
        tasks.projects(),
        tasks.milestones(),
        study.exams(),
        study.assignments(),
        money.recurring(),
        money.debts(),
        money.debtPayments(),
        detailed ? readTimetable(first, last) : [],
      ])
      const item = (values: Pick<Dated, 'id' | 'kind' | 'day' | 'title' | 'detail' | 'to'> & Partial<Dated>): Dated => ({ time: '', done: false, ...values })
      return [
        ...due.map(({ id, title, status, due_on }) => item({ id, kind: 'task', day: due_on, title, detail: 'Task', to: `/tasks/item/${id}`, done: status === 'done' })),
        ...projects.flatMap(({ id, name, status, due_on }) =>
          within(due_on) && status !== 'archived' ? [item({ id, kind: 'project', day: due_on, title: name, detail: 'Project deadline', to: `/tasks/projects/${id}`, done: status === 'done' })] : [],
        ),
        ...milestones.flatMap(({ id, project_id, title, due_on, done }) => (within(due_on) ? [item({ id, kind: 'project', day: due_on, title, detail: 'Milestone', to: `/tasks/projects/${project_id}`, done })] : [])),
        ...exams.flatMap(({ id, title, exam_at }) => (within(localDay(exam_at)) ? [item({ id, kind: 'exam', day: localDay(exam_at), title, detail: 'Exam', to: '/study/exams', time: localTime(exam_at) })] : [])),
        ...assignments.flatMap(({ id, title, due_at, status }) =>
          due_at && within(localDay(due_at)) ? [item({ id, kind: 'assignment', day: localDay(due_at), title, detail: 'Assignment', to: '/study/exams', time: localTime(due_at), done: status === 'done' })] : [],
        ),
        ...recurring.flatMap(({ id, name, active, next_due_on, type, amount, currency }) =>
          active && within(next_due_on) ? [item({ id, kind: 'payment', day: next_due_on, title: name, detail: `${type === 'income' ? 'Income' : 'Payment'}, ${formatMoney(amount, currency)}`, to: '/money/recurring' })] : [],
        ),
        ...withPayments(debts, payments).flatMap(({ id, person, due_on, left, currency }) =>
          left > 0 && within(due_on) ? [item({ id, kind: 'payment', day: due_on, title: person, detail: `Debt, ${formatMoney(left, currency)}`, to: '/money/debts' })] : [],
        ),
        ...timetable,
      ].sort((a, b) => a.day.localeCompare(b.day) || (a.time || '99').localeCompare(b.time || '99'))
    },
  }

  async function readTimetable(first: string, last: string): Promise<Dated[]> {
    const teaches = isShown('tuition')
    const [plans, subjects, chapters, students, schedules, attendance] = await Promise.all([
      study.plans(first, last),
      study.subjects(),
      study.chapters(),
      teaches ? tuition.students() : [],
      teaches ? tuition.schedules() : [],
      !teaches ? [] : all<Attendance>((from, to) => client.from('attendance').select('id, student_id, class_on, starts_at, status').gte('class_on', first).lte('class_on', last).order('id').range(from, to)),
    ])
    const library = { subjects, chapters, topics: [], weekStartsOn: 0 }
    return [
      ...plans.map((plan) => ({
        id: plan.id,
        kind: 'study' as const,
        day: plan.planned_on,
        title: planTitle(plan, library),
        detail: `Study plan, ${formatMinutes(plan.minutes)}`,
        to: `/study/planner?day=${plan.planned_on}`,
        time: shortTime(plan.starts_at),
        done: plan.done,
      })),
      ...daysBetween(first, last).flatMap((day) =>
        classesOn(
          day,
          students,
          schedules,
          attendance.filter((record) => record.class_on === day),
        )
          .filter(({ record }) => record?.status !== 'cancelled')
          .map(({ key, student, starts_at, record }) => ({ id: `${day} ${key}`, kind: 'class' as const, day, title: student.name, detail: 'Class', to: '/tuition/attendance', time: shortTime(starts_at), done: Boolean(record) })),
      ),
    ]
  }
}
export type PlannerApi = ReturnType<typeof createPlannerApi>
