import type { SupabaseClient } from '@supabase/supabase-js'
import { addDays, dateKey, formatMinutes, localDay, localTime } from '../lib/format'
import { createStudyApi } from '../study/api'
import { planTitle } from '../study/shared'
import { createTasksApi } from '../tasks/api'

/** The server accepts no more than this. */
const MOST = 4000

/** Open tasks and study plans as text, read with the person's own sign-in. Goes out only when they add it to a question. */
export async function readEntries(client: SupabaseClient, userId: string, now = new Date()): Promise<string> {
  const today = dateKey(now)
  const study = createStudyApi(client)
  const [tasks, plans, exams, assignments, subjects, chapters] = await Promise.all([
    createTasksApi(client, userId).due(addDays(today, 30)),
    study.plans(today, addDays(today, 7)),
    study.exams(),
    study.assignments(),
    study.subjects(),
    study.chapters(),
  ])
  const library = { subjects, chapters, topics: [], weekStartsOn: 0 }
  const lines = [
    `Today is ${today}, ${now.toLocaleDateString('en-GB', { weekday: 'long' })}.`,
    ...tasks.filter((task) => task.status !== 'done').map((task) => `Task: ${task.title}, ${(task.due_on ?? '') < today ? 'overdue, was due' : 'due'} ${task.due_on}`),
    ...plans.filter((plan) => !plan.done).map((plan) => `Study plan: ${planTitle(plan, library)}, ${plan.planned_on}, ${formatMinutes(plan.minutes)}`),
    ...exams.filter((exam) => localDay(exam.exam_at) >= today).map((exam) => `Exam: ${exam.title}, ${localDay(exam.exam_at)} ${localTime(exam.exam_at)}`),
    ...assignments.flatMap((item) => (item.due_at && item.status !== 'done' ? [`Assignment: ${item.title}, due ${localDay(item.due_at)}`] : [])),
  ]
  let text = ''
  for (const line of lines) {
    if (text.length + line.length + 1 > MOST) break
    text += `${line}\n`
  }
  return text.trim()
}
