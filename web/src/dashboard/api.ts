import type { SupabaseClient } from '@supabase/supabase-js'
import { createFoodApi } from '../food/api'
import { all, check } from '../lib/database'
import { addDays } from '../lib/format'
import { rangeOf } from '../lib/period'
import { loadProfile } from '../lib/profile'
import { createMoneyApi } from '../money/api'
import { withPayments } from '../money/shared'
import { createStudyApi } from '../study/api'
import { createTasksApi } from '../tasks/api'
import { createTrackersApi } from '../trackers/api'
import { createTuitionApi } from '../tuition/api'

/** How many of the latest entries each module offers to "Recent activity". */
const LATEST = 6
/** Study days looked back on for the streak, the same as in Study. */
const YEAR = 364

export interface Profile {
  week_starts_on: number
  currency: string
}
interface DayMetric {
  day: string
  metric: string
  amount: number
}

/** One loader for each module, so each card can load, fail and be tried again on its own. */
export function createDashboardApi(client: SupabaseClient, userId: string) {
  const study = createStudyApi(client)
  const money = createMoneyApi(client)
  const tasks = createTasksApi(client, userId)
  const food = createFoodApi(client, userId)
  const tuition = createTuitionApi(client)
  const trackers = createTrackersApi(client)
  /** The last 7 days of food and water. Two cards need them. */
  let nutrition: { key: string; days: ReturnType<typeof food.days> } | undefined
  const foodDays = (last: string) => {
    if (nutrition?.key === last) return nutrition.days
    const own = { key: last, days: food.days(addDays(last, -6), last) }
    nutrition = own
    // Only questions asked at the same moment share the answer.
    const forget = () => {
      if (nutrition === own) nutrition = undefined
    }
    own.days.then(forget, forget)
    return own.days
  }
  return {
    profile: async (): Promise<Profile> => {
      const { week_starts_on, currency } = await loadProfile(client, userId)
      return { week_starts_on, currency }
    },

    study: async (today: string, weekStartsOn: number) => {
      const [subjects, chapters, totals, plans, exams, assignments, latest] = await Promise.all([
        study.subjects(),
        study.chapters(),
        study.totals(addDays(today, -YEAR), rangeOf('week', today, weekStartsOn).to),
        study.plans(today, today),
        study.exams(),
        study.assignments(),
        study.sessions({ to: today }, LATEST),
      ])
      return { library: { subjects, chapters, topics: [], weekStartsOn }, totals, plans, exams, assignments, latest, since: addDays(today, -YEAR) }
    },

    money: async (today: string) => {
      const month = rangeOf('month', today, 0)
      const [totals, budgets, latest] = await Promise.all([money.totals(month.from, month.to, true), money.budgets(today), money.entries({ to: today }, LATEST)])
      return { totals, budgets, latest }
    },

    /** Payments that repeat and debts that are still open. */
    bills: async (today: string) => {
      const [items, debts, payments] = await Promise.all([money.recurring(), money.debts(), money.debtPayments()])
      const until = addDays(today, 7)
      return { due: items.flatMap((item) => (item.active && item.next_due_on && item.next_due_on <= until ? [{ ...item, next_due_on: item.next_due_on }] : [])), debts: withPayments(debts, payments).filter((debt) => debt.left > 0) }
    },

    trackers: async () => (await trackers.trackers()).filter((tracker) => !tracker.archived),

    tasks: async (today: string) => {
      const [due, done] = await Promise.all([
        tasks.due(addDays(today, 7)),
        client.from('tasks').select('id, title, completed_on').eq('status', 'done').lte('completed_on', today).order('completed_on', { ascending: false }).order('id').limit(LATEST),
      ])
      return { due, latest: check(done) as { id: string; title: string; completed_on: string }[] }
    },
    finishTask: (id: string, today: string) => tasks.updateTask(id, { status: 'done', completed_on: today }),

    fitness: async (today: string, weekStartsOn: number) => {
      const week = rangeOf('week', today, weekStartsOn)
      const workouts = () => client.from('workouts').select('id, plan_id, name, performed_on, minutes').eq('completed', true).order('performed_on', { ascending: false }).order('created_at', { ascending: false }).order('id')
      const [plans, thisWeek, latest, weight, goal] = await Promise.all([
        client.from('workout_plans').select('id, name, weekdays').eq('archived', false).order('name').order('id'),
        workouts().gte('performed_on', week.from).lte('performed_on', week.to),
        workouts().lte('performed_on', today).limit(LATEST),
        client.from('body_measurements').select('weight_kg').gt('weight_kg', 0).order('measured_on', { ascending: false }).limit(1),
        client.from('goals').select('target').eq('module', 'fitness').eq('metric', 'weekly_workouts').eq('status', 'active').order('created_at').order('id').limit(1),
      ])
      return {
        plans: check(plans) as { id: string; name: string; weekdays: number[] }[],
        week: check(thisWeek) as WorkoutLine[],
        latest: check(latest) as WorkoutLine[],
        weight: (check(weight) as { weight_kg: number }[])[0]?.weight_kg ?? null,
        weeklyTarget: (check(goal) as { target: number }[])[0]?.target ?? null,
      }
    },

    food: async (today: string) => {
      const [days, targets, planned, latest] = await Promise.all([foodDays(today), food.targets(), food.planned(today, today), food.entries(addDays(today, -30), today)])
      return { today: days.find((row) => row.day === today), targets, planned, latest: latest.slice(0, LATEST) }
    },

    tuition: async (today: string) => {
      const [students, schedules, attendance, unpaid, payments] = await Promise.all([
        tuition.students(),
        tuition.schedules(),
        tuition.attendanceOn(today),
        tuition.unpaidDues(),
        tuition.payments(rangeOf('month', today, 0).from),
      ])
      return { students, schedules, attendance, unpaid, payments }
    },

    /** What was done on each of the last days, for all modules. */
    days: async (first: string, last: string) => {
      const [metrics, nutrition] = await Promise.all([
        all<DayMetric>((from, to) =>
          client.from('daily_metrics').select('day, metric, amount').in('metric', ['study_minutes', 'workouts', 'tasks_done']).gte('day', first).lte('day', last).order('day').order('metric').range(from, to),
        ),
        foodDays(last),
      ])
      return { metrics, nutrition }
    },
  }
}

export interface WorkoutLine {
  id: string
  plan_id: string | null
  name: string
  performed_on: string
  minutes: number | null
}
export type DashboardApi = ReturnType<typeof createDashboardApi>
export type Loaded<K extends 'study' | 'money' | 'tasks' | 'fitness' | 'food' | 'tuition' | 'days' | 'bills' | 'trackers'> = Awaited<ReturnType<DashboardApi[K]>>
