import { useState } from 'react'
import { Field, Form, Select, TextArea } from '../components/form'
import { addDays, formatDate, fromKey, localDay, localTime } from '../lib/format'
import { daysBetween } from '../lib/period'
import { attempt } from '../lib/useRemote'
import { WEEKDAYS } from '../tuition/shared'
import type { Assignment, AssignmentInput, Chapter, Exam, ExamInput, Plan, PlanInput, Priority, Session, SessionInput, Subject, SubjectInput, Topic } from './api'
import { PRIORITIES, type Library } from './shared'

const orNull = (value: string | undefined) => value?.trim() || null
/** Names of the ticked checkboxes that start with a prefix, without it. */
const ticked = (values: Record<string, string>, prefix: string) => Object.keys(values).flatMap((name) => (name.startsWith(prefix) ? [name.slice(prefix.length)] : []))
const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))
const moment = (day: string, time: string) => new Date(`${day}T${time}`).toISOString()

export function SubjectForm({ subject, onSave }: { subject?: Subject; onSave: (input: SubjectInput) => Promise<void> }) {
  return (
    <Form
      submitLabel="Save subject"
      validate={(v) => ({ name: v.name?.trim() ? undefined : 'Enter a name.' })}
      onSubmit={(v) =>
        attempt(() => onSave({ name: v.name?.trim() ?? '', code: orNull(v.code), semester: orNull(v.semester), target_grade: orNull(v.target_grade), description: v.description?.trim() ?? '' }))
      }
    >
      {(errors) => (
        <>
          <Field label="Name" name="name" maxLength={200} defaultValue={subject?.name} error={errors.name} />
          <div className="field-row">
            <Field label="Course code" name="code" maxLength={200} defaultValue={subject?.code ?? ''} />
            <Field label="Semester" name="semester" maxLength={200} defaultValue={subject?.semester ?? ''} />
            <Field label="Target grade" name="target_grade" maxLength={200} defaultValue={subject?.target_grade ?? ''} />
          </div>
          <TextArea label="Description" name="description" maxLength={10000} defaultValue={subject?.description} />
        </>
      )}
    </Form>
  )
}

/** For a chapter or a topic. */
export function TitleForm({ item, label, onSave }: { item?: Pick<Chapter | Topic, 'title' | 'notes'>; label: string; onSave: (input: { title: string; notes: string }) => Promise<void> }) {
  return (
    <Form
      submitLabel={label}
      validate={(v) => ({ title: v.title?.trim() ? undefined : 'Enter a title.' })}
      onSubmit={(v) => attempt(() => onSave({ title: v.title?.trim() ?? '', notes: v.notes?.trim() ?? '' }))}
    >
      {(errors) => (
        <>
          <Field label="Title" name="title" maxLength={200} defaultValue={item?.title} error={errors.title} />
          <TextArea label="Notes" name="notes" maxLength={10000} defaultValue={item?.notes} />
        </>
      )}
    </Form>
  )
}

export function TopicsForm({ onSave }: { onSave: (titles: string[]) => Promise<void> }) {
  const read = (value: string | undefined) => (value ?? '').split('\n').map((line) => line.trim()).filter(Boolean)
  return (
    <Form
      submitLabel="Add topics"
      validate={(v) => {
        const titles = read(v.titles)
        return { titles: !titles.length ? 'Enter at least one topic.' : titles.some((title) => title.length > 200) ? 'Keep each topic under 200 characters.' : undefined }
      }}
      onSubmit={(v) => attempt(() => onSave(read(v.titles)))}
    >
      {(errors) => (
        <>
          <TextArea label="Topics, one per line" name="titles" rows={5} />
          {errors.titles && <p className="error">{errors.titles}</p>}
        </>
      )}
    </Form>
  )
}

/** A subject, then one of its chapters. */
export function SubjectPicker({ library, value, onChange }: { library: Library; value: { subject: string; chapter: string }; onChange: (value: { subject: string; chapter: string }) => void }) {
  const subjects = library.subjects.filter((subject) => !subject.archived || subject.id === value.subject)
  return (
    <div className="field-row">
      <Select label="Subject" name="subject_id" value={value.subject} onChange={(event) => onChange({ subject: event.target.value, chapter: '' })}>
        <option value="">No subject</option>
        {subjects.map((subject) => (
          <option key={subject.id} value={subject.id}>
            {subject.name}
          </option>
        ))}
      </Select>
      <Select label="Chapter" name="chapter_id" value={value.chapter} disabled={!value.subject} onChange={(event) => onChange({ ...value, chapter: event.target.value })}>
        <option value="">No chapter</option>
        {library.chapters
          .filter((chapter) => chapter.subject_id === value.subject)
          .map((chapter) => (
            <option key={chapter.id} value={chapter.id}>
              {chapter.title}
            </option>
          ))}
      </Select>
    </div>
  )
}

const MAX_REPEATS = 366

/** The days a repeating plan falls on, from its first day to `until`. */
export function repeatDays(first: string, repeat: string, weekdays: number[], until: string): string[] {
  if (repeat === 'none') return [first]
  const days = daysBetween(first, until)
  return repeat === 'daily' ? days : days.filter((day) => weekdays.includes(fromKey(day).getDay()))
}

/**
 * New plans can repeat. When editing one of a series, the changes can also reach its later plans.
 */
export function PlanForm({
  plan,
  preset,
  library,
  day,
  onSave,
}: {
  plan?: Plan
  preset?: Partial<PlanInput>
  library: Library
  day: string
  onSave: (input: PlanInput, options: { days: string[]; series: boolean }) => Promise<void>
}) {
  const start = plan ?? preset
  const [picked, setPicked] = useState({ subject: start?.subject_id ?? '', chapter: start?.chapter_id ?? '' })
  const [repeat, setRepeat] = useState('none')
  const [first, setFirst] = useState(plan?.planned_on ?? day)
  const read = (v: Record<string, string>) => repeatDays(v.planned_on ?? '', repeat, ticked(v, 'weekday:').map(Number), v.until ?? '')
  return (
    <Form
      submitLabel="Save plan"
      validate={(v) => ({
        planned_on: v.planned_on ? undefined : 'Choose the date.',
        starts_at: v.starts_at ? undefined : 'Choose a start time.',
        ends_at: !v.ends_at ? 'Choose an end time.' : v.starts_at && v.ends_at <= v.starts_at ? 'The end must be after the start, on the same day.' : undefined,
        until:
          repeat === 'none' || !v.planned_on
            ? undefined
            : !v.until || v.until < v.planned_on
              ? 'Choose an end date after the first day.'
              : v.until > addDays(v.planned_on, MAX_REPEATS)
                ? 'Repeat for at most one year.'
                : !read(v).length
                  ? 'Choose at least one weekday that falls before the end date.'
                  : undefined,
      })}
      onSubmit={(v) =>
        attempt(() =>
          onSave(
            {
              title: orNull(v.title),
              subject_id: picked.subject || null,
              chapter_id: picked.chapter || null,
              exam_id: start?.exam_id ?? null,
              planned_on: v.planned_on ?? '',
              starts_at: v.starts_at ?? '',
              ends_at: v.ends_at ?? '',
              minutes: minutesOf(v.ends_at ?? '') - minutesOf(v.starts_at ?? ''),
              priority: v.priority as Priority,
              notes: v.notes?.trim() ?? '',
            },
            { days: read(v), series: v.scope === 'later' },
          ),
        )
      }
    >
      {(errors) => (
        <>
          <Field label="Title (optional)" name="title" maxLength={200} defaultValue={start?.title ?? ''} placeholder="Uses the chapter or subject name" />
          <SubjectPicker library={library} value={picked} onChange={setPicked} />
          <div className="field-row">
            <Field label="Date" name="planned_on" type="date" value={first} onChange={(event) => setFirst(event.target.value)} error={errors.planned_on} />
            <Select label="Priority" name="priority" defaultValue={start?.priority ?? 'medium'}>
              {Object.entries(PRIORITIES).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </div>
          <div className="field-row">
            <Field label="Starts at" name="starts_at" type="time" defaultValue={(start?.starts_at ?? '').slice(0, 5)} error={errors.starts_at} />
            <Field label="Ends at" name="ends_at" type="time" defaultValue={(start?.ends_at ?? '').slice(0, 5)} error={errors.ends_at} />
          </div>
          {!plan && (
            <>
              <div className="field-row">
                <Select label="Repeats" name="repeat" value={repeat} onChange={(event) => setRepeat(event.target.value)}>
                  <option value="none">Does not repeat</option>
                  <option value="daily">Every day</option>
                  <option value="weekly">Every week</option>
                </Select>
                {repeat !== 'none' && <Field label="Until" name="until" type="date" min={first} error={errors.until} />}
              </div>
              {repeat === 'weekly' && first && (
                // Starts with the weekday of the chosen date.
                <fieldset className="check-list" key={fromKey(first).getDay()}>
                  <legend>On</legend>
                  {WEEKDAYS.map((name, index) => (
                    <label key={name}>
                      <input type="checkbox" name={`weekday:${index}`} defaultChecked={fromKey(first).getDay() === index} />
                      {name}
                    </label>
                  ))}
                </fieldset>
              )}
            </>
          )}
          {plan?.series_id && (
            <>
              <Select label="Apply to" name="scope">
                <option value="one">This session only</option>
                <option value="later">This and later unfinished sessions</option>
              </Select>
              <p className="muted">A new date only moves this session.</p>
            </>
          )}
          <TextArea label="Notes" name="notes" maxLength={10000} defaultValue={start?.notes} />
        </>
      )}
    </Form>
  )
}

export function SessionForm({
  session,
  library,
  today,
  onSave,
}: {
  session?: Partial<Session>
  library: Library
  today: string
  onSave: (input: SessionInput, topics: string[]) => Promise<void>
}) {
  const [picked, setPicked] = useState({ subject: session?.subject_id ?? '', chapter: session?.chapter_id ?? '' })
  const topics = library.topics.filter((topic) => topic.chapter_id === picked.chapter)
  const whole = (value: string | undefined) => (/^\d{0,4}$/.test(value?.trim() ?? '') ? Number(value) : NaN)
  const total = (v: Record<string, string>) => whole(v.hours) * 60 + whole(v.minutes)
  const minutes = session?.minutes ?? 0
  return (
    <Form
      submitLabel="Save session"
      validate={(v) => ({
        studied_on: v.studied_on ? undefined : 'Choose the date.',
        minutes: total(v) >= 1 && total(v) <= 1440 ? undefined : 'Enter between 1 minute and 24 hours.',
        break_minutes: whole(v.break_minutes) <= 1440 ? undefined : 'Enter whole minutes, up to 24 hours.',
      })}
      onSubmit={(v) =>
        attempt(() =>
          onSave(
            {
              id: session?.id,
              subject_id: picked.subject || null,
              chapter_id: picked.chapter || null,
              plan_id: session?.plan_id ?? null,
              started_at: session?.started_at ?? null,
              studied_on: v.studied_on ?? '',
              minutes: total(v),
              break_minutes: whole(v.break_minutes),
              notes: v.notes?.trim() ?? '',
            },
            ticked(v, 'topic:'),
          ),
        )
      }
    >
      {(errors) => (
        <>
          <SubjectPicker library={library} value={picked} onChange={setPicked} />
          <Field label="Date" name="studied_on" type="date" defaultValue={session?.studied_on ?? today} error={errors.studied_on} />
          <div className="field-row three">
            <Field label="Hours" name="hours" inputMode="numeric" defaultValue={Math.floor(minutes / 60)} />
            <Field label="Minutes" name="minutes" inputMode="numeric" defaultValue={minutes % 60} error={errors.minutes} />
            <Field label="Break minutes" name="break_minutes" inputMode="numeric" defaultValue={session?.break_minutes ?? 0} error={errors.break_minutes} />
          </div>
          {topics.length > 0 && (
            <fieldset className="check-list" key={picked.chapter}>
              <legend>Topics completed in this session</legend>
              {topics.map((topic) => (
                <label key={topic.id}>
                  <input type="checkbox" name={`topic:${topic.id}`} defaultChecked={session?.topic_ids?.includes(topic.id)} />
                  {topic.title}
                </label>
              ))}
            </fieldset>
          )}
          <TextArea label="Notes" name="notes" maxLength={10000} defaultValue={session?.notes} />
        </>
      )}
    </Form>
  )
}

export function ExamForm({ exam, library, onSave }: { exam?: Exam; library: Library; onSave: (input: ExamInput, chapters: string[]) => Promise<void> }) {
  const [subject, setSubject] = useState(exam?.subject_id ?? '')
  const chapters = library.chapters.filter((chapter) => chapter.subject_id === subject)
  return (
    <Form
      submitLabel="Save exam"
      validate={(v) => ({ title: v.title?.trim() ? undefined : 'Enter a title.', day: v.day ? undefined : 'Choose the date.', time: v.time ? undefined : 'Choose the time.' })}
      onSubmit={(v) =>
        attempt(() =>
          onSave(
            {
              id: exam?.id,
              title: v.title?.trim() ?? '',
              subject_id: subject || null,
              exam_at: moment(v.day ?? '', v.time ?? ''),
              location: orNull(v.location),
              result: orNull(v.result),
              notes: v.notes?.trim() ?? '',
            },
            ticked(v, 'chapter:'),
          ),
        )
      }
    >
      {(errors) => (
        <>
          <Field label="Title" name="title" maxLength={200} defaultValue={exam?.title} error={errors.title} />
          <Select label="Subject" name="subject_id" value={subject} onChange={(event) => setSubject(event.target.value)}>
            <option value="">No subject</option>
            {library.subjects
              .filter((item) => !item.archived || item.id === subject)
              .map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
          </Select>
          <div className="field-row">
            <Field label="Date" name="day" type="date" defaultValue={exam ? localDay(exam.exam_at) : ''} error={errors.day} />
            <Field label="Time" name="time" type="time" defaultValue={exam ? localTime(exam.exam_at) : '10:00'} error={errors.time} />
          </div>
          <div className="field-row">
            <Field label="Place" name="location" maxLength={200} defaultValue={exam?.location ?? ''} />
            <Field label="Result" name="result" maxLength={200} defaultValue={exam?.result ?? ''} />
          </div>
          {chapters.length > 0 && (
            <fieldset className="check-list" key={subject}>
              <legend>Chapters covered (none means all)</legend>
              {chapters.map((chapter) => (
                <label key={chapter.id}>
                  <input type="checkbox" name={`chapter:${chapter.id}`} defaultChecked={exam?.chapter_ids.includes(chapter.id)} />
                  {chapter.title}
                </label>
              ))}
            </fieldset>
          )}
          <TextArea label="Notes" name="notes" maxLength={10000} defaultValue={exam?.notes} />
        </>
      )}
    </Form>
  )
}

export const ASSIGNMENT_STATUSES: Record<Assignment['status'], string> = { todo: 'To do', in_progress: 'In progress', done: 'Completed' }

export function AssignmentForm({ assignment, library, onSave }: { assignment?: Assignment; library: Library; onSave: (input: AssignmentInput) => Promise<void> }) {
  return (
    <Form
      submitLabel="Save assignment"
      validate={(v) => ({ title: v.title?.trim() ? undefined : 'Enter a title.', time: !v.day || v.time ? undefined : 'Choose the time.' })}
      onSubmit={(v) =>
        attempt(() =>
          onSave({
            title: v.title?.trim() ?? '',
            subject_id: v.subject_id || null,
            due_at: v.day && v.time ? moment(v.day, v.time) : null,
            status: v.status as Assignment['status'],
            notes: v.notes?.trim() ?? '',
          }),
        )
      }
    >
      {(errors) => (
        <>
          <Field label="Title" name="title" maxLength={200} defaultValue={assignment?.title} error={errors.title} />
          <div className="field-row">
            <Select label="Subject" name="subject_id" defaultValue={assignment?.subject_id ?? ''}>
              <option value="">No subject</option>
              {library.subjects
                .filter((subject) => !subject.archived || subject.id === assignment?.subject_id)
                .map((subject) => (
                  <option key={subject.id} value={subject.id}>
                    {subject.name}
                  </option>
                ))}
            </Select>
            <Select label="Status" name="status" defaultValue={assignment?.status ?? 'todo'}>
              {Object.entries(ASSIGNMENT_STATUSES).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </div>
          <div className="field-row">
            <Field label="Due date" name="day" type="date" defaultValue={assignment?.due_at ? localDay(assignment.due_at) : ''} hint="Leave empty if there is no deadline." />
            <Field label="Due time" name="time" type="time" defaultValue={assignment?.due_at ? localTime(assignment.due_at) : '23:59'} error={errors.time} />
          </div>
          <TextArea label="Notes" name="notes" maxLength={10000} defaultValue={assignment?.notes} />
        </>
      )}
    </Form>
  )
}

export const describeRepeat = (days: string[]) => `${days.length} sessions, ${formatDate(days[0] ?? '')} to ${formatDate(days.at(-1) ?? '')}`
