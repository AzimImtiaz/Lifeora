import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { card, closeApps, dialog, openApp, press, submit, PASSWORD, visit } from './app'
import { ALICE, createDatabase } from './database'
import { createTestServer, type TestServer } from './server'

const AMINA = 'amina@example.test'
const RAFI = 'rafi@example.test'
/** The Supabase client tries a failed read again for about 7 seconds before giving up. */
const RETRIES = { timeout: 15_000 }
const TODAY = '2026-12-27'
let server: TestServer
let amina: string

beforeAll(async () => {
  server = await createTestServer()
  amina = await server.addUser(AMINA, PASSWORD, 'Amina')
  await server.addUser(RAFI, PASSWORD, 'Rafi')
}, 30_000)
beforeEach(async () => {
  // A Sunday.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 27, 9) })
  await server.database.db.exec('delete from public.study_sessions; delete from public.study_plans; delete from public.study_timers; delete from public.exams; delete from public.assignments; delete from public.subjects')
})
afterEach(async () => {
  vi.useRealTimers()
  server.auth.state.offline = false
  await closeApps()
})

const rows = async (sql: string) => (await server.database.db.query<Record<string, unknown>>(sql)).rows
const add = (table: string, values: Record<string, unknown>) => server.database.insert(amina, table, values)
const asAmina = (sql: string) => server.database.as(amina, async (tx) => (await tx.query<Record<string, unknown>>(sql)).rows)
async function course() {
  const subject = await add('subjects', { name: 'Circuits', code: 'EEE 101' })
  const chapter = await add('chapters', { subject_id: subject, title: 'Diodes' })
  const topic = await add('study_topics', { chapter_id: chapter, title: 'Bias' })
  await add('study_topics', { chapter_id: chapter, title: 'Clippers', position: 1 })
  return { subject, chapter, topic }
}

describe('rules in the database', () => {
  it('keeps everything that was saved before the study migration', async () => {
    const [maths, circuits, chapter] = [1, 2, 3].map((n) => `00000000-0000-4000-9000-00000000000${n}`)
    const { db } = await createDatabase({
      '20261227120000_study_details.sql': `
        insert into public.subjects (id, user_id, name) values ('${maths}', '${ALICE}', 'Maths'), ('${circuits}', '${ALICE}', 'Circuits');
        insert into public.chapters (id, user_id, subject_id, title, status) values ('${chapter}', '${ALICE}', '${circuits}', 'Diodes', 'done');
        insert into public.study_plans (user_id, subject_id, chapter_id, planned_on, minutes, notes) values ('${ALICE}', '${maths}', '${chapter}', '2026-01-05', 45, 'Old plan');
        insert into public.study_sessions (user_id, subject_id, chapter_id, studied_on, minutes, notes) values ('${ALICE}', '${maths}', '${chapter}', '2026-01-05', 50, 'Old session'), ('${ALICE}', '${maths}', null, '2026-01-06', 20, '');
        insert into public.exams (user_id, subject_id, title, exam_at) values ('${ALICE}', '${maths}', 'Old exam', '2026-02-01T10:00:00Z');`,
    })
    const read = async (sql: string) => (await db.query(sql)).rows
    expect(await read('select name from public.subjects order by 1')).toEqual([{ name: 'Circuits' }, { name: 'Maths' }])
    expect(await read('select title, status, notes from public.chapters')).toEqual([{ title: 'Diodes', status: 'done', notes: '' }])
    // The subject now follows the chapter.
    expect(await read('select subject_id, minutes, notes, starts_at, priority from public.study_plans')).toEqual([{ subject_id: circuits, minutes: 45, notes: 'Old plan', starts_at: null, priority: 'medium' }])
    expect(await read('select subject_id, minutes, notes, break_minutes from public.study_sessions order by studied_on')).toEqual([
      { subject_id: circuits, minutes: 50, notes: 'Old session', break_minutes: 0 },
      { subject_id: maths, minutes: 20, notes: '', break_minutes: 0 },
    ])
    expect(await read('select title from public.exams')).toEqual([{ title: 'Old exam' }])
    await db.close()
  })

  it('keeps plans that were made before times existed, and checks new times', async () => {
    await add('study_plans', { planned_on: TODAY, minutes: 60 })
    await add('study_plans', { planned_on: TODAY, minutes: 90, starts_at: '09:00', ends_at: '10:30' })
    const plan = { planned_on: TODAY, minutes: 60 }
    await expect(add('study_plans', { ...plan, starts_at: '10:00', ends_at: '09:00' })).rejects.toThrow(/study_plans_time/)
    await expect(add('study_plans', { ...plan, starts_at: '10:00' })).rejects.toThrow(/study_plans_time/)
    await expect(add('study_plans', { ...plan, starts_at: '10:00', ends_at: '10:30' })).rejects.toThrow(/study_plans_time/)
  })

  it('accepts a chapter only with its own subject, and keeps history when they are deleted', async () => {
    const { subject, chapter, topic } = await course()
    const other = await add('subjects', { name: 'Maths' })
    await expect(add('study_sessions', { subject_id: other, chapter_id: chapter, studied_on: TODAY, minutes: 5 })).rejects.toThrow(/foreign key/)
    await asAmina(`select public.save_study_session('${JSON.stringify({ subject_id: subject, chapter_id: chapter, studied_on: TODAY, minutes: 5 })}', array['${topic}']::uuid[], false)`)
    await add('study_plans', { subject_id: subject, chapter_id: chapter, planned_on: TODAY, minutes: 5 })
    await asAmina(`delete from public.subjects where id = '${subject}'`)
    expect(await rows('select subject_id, chapter_id, minutes from public.study_sessions union all select subject_id, chapter_id, minutes from public.study_plans')).toEqual([
      { subject_id: null, chapter_id: null, minutes: 5 },
      { subject_id: null, chapter_id: null, minutes: 5 },
    ])
  })

  it('works out chapter progress from topics', async () => {
    const { chapter, topic } = await course()
    const read = async () => (await asAmina('select units::int, units_done::int, status from public.chapter_progress'))[0]
    expect(await read()).toEqual({ units: 2, units_done: 0, status: 'not_started' })
    await asAmina(`update public.study_topics set status = 'done' where id = '${topic}'`)
    expect(await read()).toEqual({ units: 2, units_done: 1, status: 'in_progress' })
    await asAmina("update public.study_topics set status = 'done'")
    expect(await read()).toEqual({ units: 2, units_done: 2, status: 'done' })
    await asAmina(`delete from public.study_topics; update public.chapters set status = 'in_progress' where id = '${chapter}'`.split(';')[0] ?? '')
    expect(await read()).toEqual({ units: 1, units_done: 0, status: 'not_started' })
  })

  it('saves a timer once, and saves nothing when part of it is refused', async () => {
    await add('study_timers', { mode: 'stopwatch', started_at: '2026-12-27T03:00:00Z' })
    const save = (topics: string) => asAmina(`select public.save_study_session('{"studied_on":"${TODAY}","minutes":5}', ${topics}, true)`)
    await expect(save(`array['${amina}']::uuid[]`)).rejects.toThrow(/foreign key/)
    expect(await rows('select 1 from public.study_sessions')).toEqual([])
    expect(await rows('select 1 from public.study_timers')).toHaveLength(1)
    await save("'{}'")
    await expect(save("'{}'")).rejects.toThrow(/already saved or discarded/)
    expect(await rows('select 1 from public.study_sessions')).toHaveLength(1)
  })
})

describe('subjects, chapters and topics', () => {
  it('manages a course from empty to completed, and deletes it', async () => {
    const { router } = await openApp(server, '/study/subjects', AMINA)
    expect(await screen.findByText('No subjects yet')).toBeVisible()
    await press('Add subject')
    const box = await dialog('Add subject')
    await press('Save subject', box)
    expect(within(box).getByText('Enter a name.')).toBeVisible()
    await submit('Add subject', { Name: 'Circuits', 'Course code': 'EEE 101', Semester: 'Fall 2026', 'Target grade': 'A+', Description: 'Analog basics' }, 'Save subject')
    const progress = await card('Progress')
    for (const text of ['EEE 101', 'Fall 2026', 'A+', 'Analog basics', 'No chapters yet']) expect(within(progress).getByText(text)).toBeVisible()

    await press('Add chapter')
    await submit('Add chapter', { Title: 'Diodes', Notes: 'Read twice' }, 'Add chapter')
    expect(await screen.findByText('Read twice')).toBeVisible()
    await userEvent.selectOptions(screen.getByLabelText('Status of Diodes'), 'Completed')
    expect(await within(progress).findByText('1 of 1 · 100%')).toBeVisible()

    await press('Add topics: Diodes')
    await submit('Topics for Diodes', { 'Topics, one per line': 'Bias\n\n  Clippers  ' }, 'Add topics')
    expect(await within(progress).findByText('0 of 2 · 0%')).toBeVisible()
    await userEvent.selectOptions(screen.getByLabelText('Status of Bias'), 'Completed')
    expect(await screen.findByText('1 of 2 topics · 50%')).toBeVisible()
    expect(screen.getByRole('meter', { name: 'In Progress' })).toBeVisible()
    await press('Edit topic: Clippers')
    await submit('Edit topic', { Title: 'Clampers', Notes: 'Lab 3' }, 'Save topic')
    expect(await screen.findByText('Lab 3')).toBeVisible()
    await press('Delete topic: Clampers')
    await submit('Delete topic', {}, 'Delete topic')
    expect(await within(progress).findByText('1 of 1 · 100%')).toBeVisible()
    expect(await rows('select title, status from public.study_topics')).toEqual([{ title: 'Bias', status: 'done' }])

    await press('Edit')
    await submit('Edit subject', { Name: 'Electronics', 'Course code': '' }, 'Save subject')
    expect(await screen.findByRole('heading', { name: 'Electronics' })).toBeVisible()
    await press('Archive')
    await submit('Archive subject', {}, 'Archive subject')
    expect(await screen.findByText('(archived)')).toBeVisible()
    await press('Edit chapter: Diodes')
    await submit('Edit chapter', { Title: 'Diode circuits' }, 'Save chapter')
    await press('Delete chapter: Diode circuits')
    await submit('Delete chapter', {}, 'Delete chapter')
    expect(await screen.findByText(/^No chapters yet\. Add one/)).toBeVisible()
    await press('Delete')
    await submit('Delete subject', {}, 'Delete subject')
    await waitFor(() => expect(router.state.location.pathname).toBe('/study/subjects'))
    expect(await screen.findByText('No subjects yet')).toBeVisible()
    expect(await rows('select 1 from public.subjects')).toEqual([])
  })

  it('searches and filters subjects', async () => {
    await add('subjects', { name: 'Circuits', code: 'EEE 101', semester: 'Fall' })
    await add('subjects', { name: 'Maths', semester: 'Spring' })
    await add('subjects', { name: 'Old', archived: true })
    await openApp(server, '/study/subjects', AMINA)
    expect(await screen.findByRole('heading', { name: 'Maths' })).toBeVisible()
    expect(screen.queryByRole('heading', { name: 'Old' })).not.toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('Search'), 'eee')
    expect(screen.queryByRole('heading', { name: 'Maths' })).not.toBeInTheDocument()
    await userEvent.selectOptions(screen.getByLabelText('Semester'), 'Spring')
    expect(screen.getByText('No matching subjects')).toBeVisible()
  })
})

describe('planner', () => {
  it('plans, checks times, moves, finishes and deletes a session', async () => {
    await course()
    await openApp(server, '/study/planner', AMINA)
    expect(await screen.findByRole('heading', { name: '27 Dec to 2 Jan 2027' })).toBeVisible()
    await press('Plan a session')
    const box = await dialog('Plan a session')
    await userEvent.type(within(box).getByLabelText('Starts at'), '18:00')
    await userEvent.type(within(box).getByLabelText('Ends at'), '17:00')
    await press('Save plan', box)
    expect(within(box).getByText(/end must be after the start/)).toBeVisible()
    await submit('Plan a session', { Subject: 'Circuits', Chapter: 'Diodes', Priority: 'High', 'Ends at': '19:30' }, 'Save plan')
    const sunday = screen.getByRole('region', { name: 'Sunday 27 December' })
    await userEvent.click(await within(sunday).findByRole('button', { name: 'Diodes, 18:00 to 19:30, high priority' }))
    await submit('Edit plan', { Date: '2026-12-29', 'Title (optional)': 'Diode problems' }, 'Save plan')
    const tuesday = screen.getByRole('region', { name: 'Tuesday 29 December' })
    expect(await within(tuesday).findByText('Diode problems')).toBeVisible()
    expect(await rows('select title, planned_on::text, starts_at::text, minutes, priority from public.study_plans')).toEqual([
      { title: 'Diode problems', planned_on: '2026-12-29', starts_at: '18:00:00', minutes: 90, priority: 'high' },
    ])

    await userEvent.click(within(tuesday).getByRole('link', { name: 'Open Tuesday 29 December' }))
    await press('Done: Diode problems')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Done: Diode problems' })).toHaveAttribute('aria-pressed', 'true'))
    await press('Delete plan: Diode problems')
    await submit('Delete plan', {}, 'Delete plan')
    expect(await screen.findByText('Nothing planned')).toBeVisible()
  })

  it('repeats weekly, then edits and deletes one or the rest without touching finished ones', async () => {
    await openApp(server, '/study/planner?view=month', AMINA)
    await press('Plan a session')
    const box = await dialog('Plan a session')
    await userEvent.selectOptions(within(box).getByLabelText('Repeats'), 'Every week')
    expect(within(box).getByLabelText('Sunday')).toBeChecked()
    await submit('Plan a session', { 'Title (optional)': 'Revise', 'Starts at': '08:00', 'Ends at': '09:00', Wednesday: 'yes', Until: '2027-01-10' }, 'Save plan')
    const days = () => rows('select planned_on::text as day, title, starts_at::text as at from public.study_plans order by 1')
    await waitFor(async () => expect((await days()).map((row) => row.day)).toEqual(['2026-12-27', '2026-12-30', '2027-01-03', '2027-01-06', '2027-01-10']))
    expect(await rows('select count(distinct series_id)::int as n from public.study_plans')).toEqual([{ n: 1 }])
    await asAmina("update public.study_plans set done = true where planned_on = '2027-01-10'")

    await userEvent.click(await screen.findByRole('link', { name: 'Open Wednesday 30 December' }))
    await press('Edit plan: Revise')
    await submit('Edit plan', { 'Title (optional)': 'Practice', Date: '2026-12-31', 'Starts at': '07:00', 'Apply to': 'This and later unfinished sessions' }, 'Save plan')
    await waitFor(async () =>
      expect(await days()).toEqual([
        { day: '2026-12-27', title: 'Revise', at: '08:00:00' },
        { day: '2026-12-31', title: 'Practice', at: '07:00:00' },
        { day: '2027-01-03', title: 'Practice', at: '07:00:00' },
        { day: '2027-01-06', title: 'Practice', at: '07:00:00' },
        { day: '2027-01-10', title: 'Revise', at: '08:00:00' },
      ]),
    )
    await press('Next day')
    await press('Delete plan: Practice')
    await submit('Delete repeating plan', { Delete: 'This session only' }, 'Delete')
    await waitFor(async () => expect(await days()).toHaveLength(4))
    await userEvent.click(within(screen.getByRole('group', { name: 'View' })).getByRole('button', { name: 'List' }))
    await press('Next month')
    await userEvent.click((await screen.findAllByRole('button', { name: 'Delete plan: Practice' }))[0] as HTMLElement)
    await submit('Delete repeating plan', { Delete: 'This and later unfinished sessions' }, 'Delete')
    await waitFor(async () => expect((await days()).map((row) => row.day)).toEqual(['2026-12-27', '2027-01-10']))
  })

  it('shows deadlines in the calendar, and filters the list', async () => {
    const { subject } = await course()
    await add('exams', { title: 'Final', exam_at: new Date(2026, 11, 30, 10).toISOString() })
    await add('assignments', { title: 'Lab report', due_at: new Date(2026, 11, 31, 23, 59).toISOString() })
    await add('study_plans', { title: 'Low one', planned_on: TODAY, minutes: 30, priority: 'low' })
    await add('study_plans', { title: 'With subject', subject_id: subject, planned_on: TODAY, minutes: 30 })
    await openApp(server, '/study/planner', AMINA)
    expect(within(await screen.findByRole('region', { name: 'Wednesday 30 December' })).getByRole('link', { name: '10:00 Exam: Final' })).toBeVisible()
    expect(within(screen.getByRole('region', { name: 'Thursday 31 December' })).getByRole('link', { name: '23:59 Due: Lab report' })).toBeVisible()
    await press('List')
    expect(await screen.findByText('2 · 1 h')).toBeVisible()
    await userEvent.selectOptions(screen.getByLabelText('Priority'), 'Low')
    expect(screen.queryByText('With subject')).not.toBeInTheDocument()
    await userEvent.selectOptions(screen.getByLabelText('Subject'), 'Circuits')
    expect(screen.getByText('No matching sessions')).toBeVisible()
  })
})

describe('timer and sessions', () => {
  const later = (minutes: number) => vi.setSystemTime(Date.now() + minutes * 60_000)

  it('runs, pauses, takes a break, survives a reload, and saves with completed topics', async () => {
    await course()
    const first = await openApp(server, '/study/timer', AMINA)
    await userEvent.selectOptions(await screen.findByLabelText('Subject'), 'Circuits')
    await userEvent.selectOptions(screen.getByLabelText('Chapter'), 'Diodes')
    await press('Start')
    await screen.findByRole('timer')
    later(30)
    await press('Pause')
    expect(await screen.findByText('Focus, paused')).toBeVisible()
    later(60)
    await press('Resume')
    await screen.findByText('Focus')
    later(10)
    await press('Take a break')
    await screen.findByText('Break')
    later(5)
    first.unmount()

    await openApp(server, '/study/subjects', AMINA)
    expect(await screen.findByText(/^Break 05:0/)).toBeVisible()
    await userEvent.click(screen.getByRole('link', { name: 'Open timer' }))
    await press('Stop and save')
    const box = await dialog('Save session')
    expect(within(box).getByLabelText('Minutes')).toHaveValue('40')
    expect(within(box).getByLabelText('Break minutes')).toHaveValue('5')
    await submit('Save session', { Bias: 'yes', Notes: 'Good focus' }, 'Save session')
    expect(await screen.findByText('Session saved.')).toBeVisible()
    expect(await rows('select minutes, break_minutes, notes, studied_on::text, started_at is not null as started from public.study_sessions')).toEqual([
      { minutes: 40, break_minutes: 5, notes: 'Good focus', studied_on: TODAY, started: true },
    ])
    expect(await rows('select title, status from public.study_topics order by position')).toEqual([
      { title: 'Bias', status: 'done' },
      { title: 'Clippers', status: 'not_started' },
    ])
    expect(await rows('select 1 from public.study_timers')).toEqual([])
  })

  it('stops a Pomodoro at its length, and can be discarded', async () => {
    await openApp(server, '/study/timer', AMINA)
    await press('Pomodoro')
    await userEvent.clear(screen.getByLabelText('Focus minutes'))
    await press('Start')
    expect(await screen.findByText('Enter 1 to 180 minutes.')).toBeVisible()
    await userEvent.type(screen.getByLabelText('Focus minutes'), '20')
    await press('Start')
    expect(await screen.findByRole('timer')).toHaveTextContent(/^(20:00|19:5\d)$/)
    later(300)
    expect(await screen.findByText('Focus finished', undefined, { timeout: 3000 })).toBeVisible()
    expect(screen.getByText('20 min focused, 0 min on break')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Pause' })).not.toBeInTheDocument()
    await press('Take a break')
    expect(await screen.findByText('Break')).toBeVisible()
    await press('Discard')
    await submit('Discard timer', {}, 'Discard timer')
    expect(await screen.findByRole('heading', { name: 'Start a study session' })).toBeVisible()
    expect(await rows('select 1 from public.study_sessions')).toEqual([])
  })

  it('refuses a second timer started from another device', async () => {
    await openApp(server, '/study/timer', AMINA)
    await screen.findByRole('heading', { name: 'Start a study session' })
    await add('study_timers', { mode: 'stopwatch', started_at: '2026-12-27T03:00:00Z' })
    await press('Start')
    expect(await screen.findByRole('alert')).toHaveTextContent('already running')
    fireEvent.focus(window)
    expect(await screen.findByRole('timer')).toBeVisible()
  })

  it('starts from a plan and marks it done when saved', async () => {
    await add('study_plans', { title: 'Read notes', planned_on: TODAY, minutes: 30 })
    await openApp(server, '/study', AMINA)
    await press('Start timer: Read notes')
    await screen.findByRole('timer')
    later(12)
    await press('Stop and save')
    await submit('Save session', {}, 'Save session')
    expect(await rows('select p.done, s.minutes from public.study_plans p join public.study_sessions s on s.plan_id = p.id')).toEqual([{ done: true, minutes: 12 }])
  })

  it('adds, edits, searches, filters, exports and deletes sessions', async () => {
    const { subject } = await course()
    await add('study_sessions', { studied_on: '2026-11-01', minutes: 20, notes: '100% done' })
    await add('study_sessions', { studied_on: '2026-11-02', minutes: 20, notes: '100 pages', subject_id: subject })
    const saved: Blob[] = []
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: (blob: Blob) => (saved.push(blob), 'blob:x'), revokeObjectURL: () => undefined }))
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
    await openApp(server, '/study/sessions', AMINA)
    await press('Add study time')
    const box = await dialog('Add study time')
    await press('Save session', box)
    expect(within(box).getByText('Enter between 1 minute and 24 hours.')).toBeVisible()
    await submit('Add study time', { Subject: 'Circuits', Chapter: 'Diodes', Hours: '1', Minutes: '30', 'Break minutes': '10', Clippers: 'yes' }, 'Save session')
    expect(await screen.findByText('10 min break · 1 topic completed')).toBeVisible()
    await press('Edit session: Circuits: Diodes, 27 Dec 2026')
    expect(within(await dialog('Edit session')).getByLabelText('Clippers')).toBeChecked()
    await submit('Edit session', { Hours: '2', Minutes: '0', Notes: 'Longer' }, 'Save session')
    expect(await screen.findByText('2 h')).toBeVisible()
    expect(await rows('select count(*)::int as n from public.study_session_topics')).toEqual([{ n: 1 }])

    await userEvent.type(screen.getByLabelText('Search'), '100%')
    expect(await screen.findByText('1 session')).toBeVisible()
    await press('Clear filters')
    await userEvent.selectOptions(await screen.findByLabelText('Subject'), 'Circuits')
    expect(await screen.findByText('2 sessions')).toBeVisible()
    await press('Export CSV')
    await waitFor(() => expect(saved).toHaveLength(1))
    expect(await saved[0]?.text()).toBe(
      '"Date","Subject","Chapter","Minutes","Break minutes","Topics completed","Notes"\r\n"2026-12-27","Circuits","Diodes","120","10","Clippers","Longer"\r\n"2026-11-02","Circuits","","20","0","","100 pages"',
    )
    await press('Delete session: Circuits: Diodes, 27 Dec 2026')
    await submit('Delete session', {}, 'Delete session')
    expect(await screen.findByText('1 session')).toBeVisible()
  })
})

describe('exams and assignments', () => {
  it('tracks preparation for the chapters covered, and plans revision', async () => {
    const { subject } = await course()
    await add('chapters', { subject_id: subject, title: 'Transistors', status: 'done' })
    await openApp(server, '/study/exams', AMINA)
    await press('Add exam')
    await submit('Add exam', { Title: 'Final', Subject: 'Circuits', Date: '2027-01-08', Time: '10:30', Place: 'Hall 2' }, 'Save exam')
    const exam = await card('Final')
    expect(within(exam).getByText('In 12 days')).toBeVisible()
    expect(within(exam).getByText('1 of 3 topics · 33%')).toBeVisible()
    await press('Edit exam: Final')
    await submit('Edit exam', { Diodes: 'yes' }, 'Save exam')
    expect(await within(exam).findByText('0 of 2 topics · 0%')).toBeVisible()

    await press('Plan revision: Final')
    await submit('Plan revision', { 'Starts at': '20:00', 'Ends at': '21:00', Repeats: 'Every day', Until: '2026-12-29' }, 'Save plan')
    expect(await within(exam).findByText(/^0 of 3 revision sessions done/)).toBeVisible()
    expect(await rows('select distinct title, priority, subject_id from public.study_plans')).toEqual([{ title: 'Revision: Final', priority: 'high', subject_id: subject }])

    await press('Edit exam: Final')
    await submit('Edit exam', { Date: '2026-12-20', Result: 'A' }, 'Save exam')
    expect(await screen.findByText('No upcoming exams.')).toBeVisible()
    expect(within(await card('Past exams')).getByText('Final')).toBeVisible()
    expect(within(await card('Final')).getByText(/Result A$/)).toBeVisible()
    await press('Delete exam: Final')
    await submit('Delete exam', {}, 'Delete exam')
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Past exams' })).not.toBeInTheDocument())
    expect(await rows('select count(*)::int as n from public.study_plans where exam_id is null')).toEqual([{ n: 3 }])
  })

  it('adds, completes, reopens and deletes assignments', async () => {
    await openApp(server, '/study/exams', AMINA)
    await press('Add assignment')
    await submit('Add assignment', { Title: 'Lab report', 'Due date': '2026-12-26', 'Due time': '18:00' }, 'Save assignment')
    expect(await screen.findByText('Overdue, was due 26 Dec 2026 at 18:00')).toBeVisible()
    await press('Edit assignment: Lab report')
    await submit('Edit assignment', { 'Due date': '2026-12-28' }, 'Save assignment')
    expect(await screen.findByText('Due 28 Dec 2026 at 18:00 (tomorrow)')).toBeVisible()
    await userEvent.selectOptions(screen.getByLabelText('Status of Lab report'), 'Completed')
    expect(await screen.findByText('Nothing to hand in.')).toBeVisible()
    expect(await rows('select status from public.assignments')).toEqual([{ status: 'done' }])
    // One tap does the same, both ways.
    await press('Completed: Lab report')
    expect(within(await card('To do')).getByText('Lab report')).toBeVisible()
    await press('Completed: Lab report')
    await card('Completed')
    await press('Delete assignment: Lab report')
    await submit('Delete assignment', {}, 'Delete assignment')
    expect(await rows('select 1 from public.assignments')).toEqual([])
  })
})

describe('overview and analytics', () => {
  it('has four tabs, and puts exams and deadlines in one list, the nearest first', async () => {
    const { subject } = await course()
    await add('exams', { title: 'Final', exam_at: new Date(2026, 11, 30, 10).toISOString() })
    await add('assignments', { title: 'Lab report', subject_id: subject, due_at: new Date(2026, 11, 28, 18).toISOString() })
    await add('assignments', { title: 'Old essay', due_at: new Date(2026, 11, 20, 18).toISOString() })
    const { router } = await openApp(server, '/study', AMINA)
    const coming = within(await card('Coming up'))
    expect(coming.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Old essayAssignmentOverdue', 'Lab reportAssignment · CircuitsTomorrow', 'FinalExamIn 3 days'])
    expect(screen.getByRole('link', { name: 'Start studying' })).toHaveAttribute('href', '/study/timer')
    const tabs = () => within(screen.getByRole('navigation', { name: 'Study' }))
    expect(tabs().getAllByRole('link').map((link) => link.textContent)).toEqual(['Overview', 'Planner', 'Exams', 'Subjects'])
    for (const page of ['timer', 'sessions', 'analytics']) {
      await visit(router, `/study/${page}`)
      expect(tabs().getByRole('link', { name: 'Overview' })).toHaveAttribute('aria-current')
    }
  })

  it('adds up a day of study in the history', async () => {
    await add('study_sessions', { studied_on: TODAY, minutes: 30 })
    await add('study_sessions', { studied_on: TODAY, minutes: 45 })
    await openApp(server, '/study/sessions', AMINA)
    expect(within(await screen.findByRole('region', { name: 'Today' })).getByText('1 h 15 min')).toBeVisible()
  })

  it('compares planned with actual time by day and subject', async () => {
    const { subject, chapter } = await course()
    await add('study_sessions', { subject_id: subject, chapter_id: chapter, studied_on: TODAY, minutes: 90 })
    await add('study_sessions', { studied_on: '2026-12-26', minutes: 30 })
    await add('study_plans', { subject_id: subject, planned_on: TODAY, minutes: 120 })
    const { router } = await openApp(server, '/study', AMINA)
    const time = within(await card('Study time'))
    expect(time.getAllByRole('definition').map((item) => item.textContent)).toEqual(['1 h 30 min', '2 days'])
    expect(time.getByText('2 h planned for today')).toBeVisible()
    await userEvent.click(time.getByRole('link', { name: 'History' }))
    await userEvent.click(within(await screen.findByRole('navigation', { name: 'Study time' })).getByRole('link', { name: 'Reports' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/study/analytics'))
    const summary = async () => within(await card('Summary')).getAllByRole('definition').map((item) => item.textContent)
    expect(await summary()).toEqual(['1 h 30 min', '2 h', '75%', '1'])
    expect(screen.getByRole('row', { name: '27 Dec 2026 2 h 1 h 30 min' })).toBeInTheDocument()
    expect(within(await card('Study consistency')).getAllByText('2 days')).toHaveLength(2)
    expect(within(await card('Chapter completion')).getByText('0 of 1 chapters · 0% of topics')).toBeVisible()
    await press('Month')
    await waitFor(async () => expect(await summary()).toEqual(['2 h', '2 h', '100%', '2']))
    expect(within(await card('Time by subject')).getByRole('row', { name: 'Circuits 2 h 1 h 30 min 75%' })).toBeVisible()
    await press('Year')
    await press('Previous year')
    expect(await screen.findByText('Nothing planned or studied in this year.')).toBeVisible()
  })
})

describe('privacy, failures and the classic app', () => {
  it('shows nothing of one person to another', async () => {
    const { subject } = await course()
    await add('study_sessions', { subject_id: subject, studied_on: TODAY, minutes: 90, notes: 'Private' })
    await add('study_plans', { title: 'Private', planned_on: TODAY, minutes: 90 })
    await add('exams', { title: 'Private', exam_at: '2027-01-08T10:00:00Z' })
    await add('study_timers', { mode: 'stopwatch', started_at: '2026-12-27T03:00:00Z' })
    const { router } = await openApp(server, `/study/subjects/${subject}`, RAFI)
    expect(await screen.findByText('Subject not found')).toBeVisible()
    for (const [page, empty] of [['', 'Nothing here yet'], ['planner', '27 Dec to 2 Jan 2027'], ['timer', 'Start a study session'], ['exams', 'No upcoming exams.'], ['sessions', 'No sessions yet']] as const) {
      await visit(router, `/study/${page}`)
      expect(await screen.findByText(empty)).toBeVisible()
      expect(document.body).not.toHaveTextContent(/Private|Circuits/)
    }
  })

  it('keeps an open form when a background refresh fails, and recovers', async () => {
    await openApp(server, '/study/subjects', AMINA)
    await press('Add subject')
    const box = await dialog('Add subject')
    await userEvent.type(within(box).getByLabelText('Name'), 'Physics')
    server.auth.state.offline = true
    fireEvent.focus(window)
    expect((await screen.findAllByText(/could not reach the server/, undefined, RETRIES))[0]).toBeVisible()
    await press('Save subject', box)
    expect(await within(box).findByRole('alert')).toHaveTextContent('could not reach the server')
    expect(within(box).getByLabelText('Name')).toHaveValue('Physics')
    server.auth.state.offline = false
    await press('Save subject', box)
    expect(await screen.findByRole('heading', { name: 'Physics' })).toBeVisible()
  })

  it('shows an error with a way to retry when the page cannot load', async () => {
    const { router } = await openApp(server, '/settings', AMINA)
    server.auth.state.offline = true
    await visit(router, '/study')
    expect(await screen.findByRole('alert', undefined, RETRIES)).toHaveTextContent('could not reach the server')
    server.auth.state.offline = false
    await press('Try again')
    expect(await screen.findByText('Nothing here yet')).toBeVisible()
  })

  it('keeps classic entries viewable, and asks visitors to sign in for the rest', async () => {
    const first = await openApp(server, '/study')
    expect(await screen.findByRole('link', { name: /Add or edit in classic app/ })).toBeVisible()
    first.unmount()
    const second = await openApp(server, '/study/classic', AMINA)
    expect(await screen.findByText('No study entries yet')).toBeVisible()
    second.unmount()
    await closeApps()
    const { router } = await openApp(server, '/study/planner')
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
  })
})
