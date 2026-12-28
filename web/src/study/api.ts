import type { SupabaseClient } from '@supabase/supabase-js'
import { all, check } from '../lib/database'
import { addOrWait } from '../lib/waiting'
import type { TimerState } from './timer'

export type Status = 'not_started' | 'in_progress' | 'done'
export type Priority = 'low' | 'medium' | 'high'
export interface SubjectInput {
  name: string
  code: string | null
  semester: string | null
  target_grade: string | null
  description: string
}
export interface Subject extends SubjectInput {
  id: string
  archived: boolean
}
export interface Chapter {
  id: string
  subject_id: string
  title: string
  position: number
  notes: string
  /** Follows the topics when there are any. */
  status: Status
  topics: number
  units: number
  units_done: number
}
export interface Topic {
  id: string
  chapter_id: string
  title: string
  position: number
  status: Status
  notes: string
}
export interface PlanInput {
  title: string | null
  subject_id: string | null
  chapter_id: string | null
  exam_id: string | null
  planned_on: string
  starts_at: string | null
  ends_at: string | null
  minutes: number
  priority: Priority
  notes: string
}
export interface Plan extends PlanInput {
  id: string
  done: boolean
  series_id: string | null
}
export interface SessionInput {
  id?: string
  subject_id: string | null
  chapter_id: string | null
  plan_id: string | null
  studied_on: string
  started_at: string | null
  minutes: number
  break_minutes: number
  notes: string
}
export interface Session extends SessionInput {
  id: string
  subject_name: string | null
  chapter_title: string | null
  topic_ids: string[]
}
export interface SessionFilters {
  search?: string
  subject?: string
  from?: string
  to?: string
}
export interface Timer extends TimerState {
  subject_id: string | null
  chapter_id: string | null
  plan_id: string | null
}
export interface ExamInput {
  id?: string
  title: string
  subject_id: string | null
  exam_at: string
  location: string | null
  result: string | null
  notes: string
}
export interface Exam extends ExamInput {
  id: string
  chapter_ids: string[]
  units: number
  units_done: number
  revisions: number
  revisions_done: number
}
export interface AssignmentInput {
  title: string
  subject_id: string | null
  due_at: string | null
  status: 'todo' | 'in_progress' | 'done'
  notes: string
}
export interface Assignment extends AssignmentInput {
  id: string
}
export interface DayTotal {
  day: string
  subject_id: string | null
  subject_name: string | null
  studied: number
  planned: number
}

const PLAN = 'id, title, subject_id, chapter_id, exam_id, planned_on, starts_at, ends_at, minutes, priority, notes, done, series_id'
const TIMER = 'mode, phase, started_at, running_since, phase_seconds, focus_seconds, break_seconds, focus_minutes, break_minutes, subject_id, chapter_id, plan_id'
const EXAM = 'id, title, subject_id, exam_at, location, result, notes, chapter_ids, units, units_done, revisions, revisions_done'

/** All reads and writes for study. The database limits every one of them to the signed-in user. */
export function createStudyApi(client: SupabaseClient) {
  const table = (name: string) => client.from(name)
  const remove = async (name: string, id: string) => void check(await table(name).delete().eq('id', id))
  const update = async (name: string, id: string, input: object) => void check(await table(name).update(input).eq('id', id))
  return {
    weekStartsOn: async () => (check(await table('profiles').select('week_starts_on').single()) as { week_starts_on: number }).week_starts_on,

    subjects: () => all<Subject>((from, to) => table('subjects').select('id, name, code, semester, target_grade, description, archived').order('name').order('id').range(from, to)),
    addSubject: async (input: SubjectInput) => (check(await table('subjects').insert(input).select('id').single()) as { id: string }).id,
    updateSubject: (id: string, input: Partial<Subject>) => update('subjects', id, input),
    removeSubject: (id: string) => remove('subjects', id),

    chapters: () =>
      all<Chapter>((from, to) =>
        table('chapter_progress').select('id, subject_id, title, position, notes, status, topics, units, units_done').order('position').order('created_at').order('id').range(from, to),
      ),
    addChapter: async (input: Pick<Chapter, 'subject_id' | 'title' | 'notes' | 'position'>) => void check(await table('chapters').insert(input)),
    updateChapter: (id: string, input: Partial<Pick<Chapter, 'title' | 'notes' | 'status'>>) => update('chapters', id, input),
    removeChapter: (id: string) => remove('chapters', id),

    topics: () => all<Topic>((from, to) => table('study_topics').select('id, chapter_id, title, position, status, notes').order('position').order('created_at').order('id').range(from, to)),
    addTopics: async (input: Pick<Topic, 'chapter_id' | 'title' | 'position'>[]) => void check(await table('study_topics').insert(input)),
    updateTopic: (id: string, input: Partial<Pick<Topic, 'title' | 'notes' | 'status'>>) => update('study_topics', id, input),
    removeTopic: (id: string) => remove('study_topics', id),

    plans: (first: string, last: string) =>
      all<Plan>((from, to) => table('study_plans').select(PLAN).gte('planned_on', first).lte('planned_on', last).order('planned_on').order('starts_at').order('id').range(from, to)),
    addPlans: (input: (PlanInput & { series_id: string | null })[]) => addOrWait(client, 'study_plans', input),
    updatePlan: (id: string, input: Partial<Plan>) => update('study_plans', id, input),
    /** Changes the unfinished plans of a repeating schedule from a day on. Each keeps its own date. */
    updateSeries: async (series: string, from: string, input: Omit<PlanInput, 'planned_on'>) =>
      void check(await table('study_plans').update(input).eq('series_id', series).gte('planned_on', from).eq('done', false)),
    removePlan: (id: string) => remove('study_plans', id),
    removeSeries: async (series: string, from: string) => void check(await table('study_plans').delete().eq('series_id', series).gte('planned_on', from).eq('done', false)),

    /** Newest first. */
    sessions: ({ search, subject, from, to }: SessionFilters, limit?: number) =>
      all<Session>((first, last) => {
        let query = table('study_history').select('id, subject_id, chapter_id, plan_id, studied_on, started_at, minutes, break_minutes, notes, subject_name, chapter_title, topic_ids')
        // Backslashes make the wildcard characters match themselves.
        if (search) query = query.ilike('search_text', `%${search.replace(/[\\%_]/g, '\\$&')}%`)
        if (subject) query = subject === 'none' ? query.is('subject_id', null) : query.eq('subject_id', subject)
        if (from) query = query.gte('studied_on', from)
        if (to) query = query.lte('studied_on', to)
        return query.order('studied_on', { ascending: false }).order('created_at', { ascending: false }).order('id').range(first, last)
      }, limit),
    saveSession: async (session: SessionInput, topics: string[], from_timer = false) => {
      // Study time that changes nothing else is a plain entry, so it can wait for a connection.
      if (!session.id && !session.plan_id && !topics.length && !from_timer) return addOrWait(client, 'study_sessions', session)
      check(await client.rpc('save_study_session', { session, topics, from_timer }))
    },
    removeSession: (id: string) => remove('study_sessions', id),

    timer: async () => (check(await table('study_timers').select(TIMER)) as Timer[])[0] ?? null,
    startTimer: async (timer: Timer) => void check(await table('study_timers').insert(timer), 'A timer is already running. Stop it first.'),
    updateTimer: async (timer: Timer) => void check(await table('study_timers').update(timer).eq('started_at', timer.started_at)),
    discardTimer: async (started_at: string) => void check(await table('study_timers').delete().eq('started_at', started_at)),

    exams: () => all<Exam>((from, to) => table('exam_status').select(EXAM).order('exam_at').order('id').range(from, to)),
    saveExam: async (exam: ExamInput, chapters: string[]) => void check(await client.rpc('save_exam', { exam, chapters })),
    removeExam: (id: string) => remove('exams', id),

    assignments: () => all<Assignment>((from, to) => table('assignments').select('id, title, subject_id, due_at, status, notes').order('due_at').order('id').range(from, to)),
    addAssignment: (input: AssignmentInput) => addOrWait(client, 'assignments', input),
    updateAssignment: (id: string, input: Partial<AssignmentInput>) => update('assignments', id, input),
    removeAssignment: (id: string) => remove('assignments', id),

    totals: (from_day: string, to_day: string) => all<DayTotal>((from, to) => client.rpc('study_totals', { from_day, to_day }).order('day').order('subject_id').range(from, to)),
  }
}

export type StudyApi = ReturnType<typeof createStudyApi>
