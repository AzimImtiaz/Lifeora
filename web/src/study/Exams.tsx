import { Check, Plus } from 'lucide-react'
import { useCallback, useState } from 'react'
import { Link } from 'react-router'
import { ConfirmButton, ModalButton } from '../components/Modal'
import { RemoteView } from '../components/RemoteView'
import { Filters, FoldCard, RowActions } from '../components/Phone'
import { Card, Meter } from '../components/ui'
import { formatDate, localDay, localTime } from '../lib/format'
import { dayCount } from '../lib/period'
import { useRemote, userMessage } from '../lib/useRemote'
import { useToday } from '../lib/useToday'
import type { Assignment, Exam } from './api'
import { ASSIGNMENT_STATUSES, AssignmentForm, ExamForm } from './forms'
import { AddPlanButton } from './plan-ui'
import { progressOf, type Library } from './shared'
import { useStudy } from './StudyLayout'
import { useNow } from '../lib/useNow'

/** "In 12 days", "Tomorrow" or "Today at 10:00". */
export function countdown(moment: string, today: string, now: number): string {
  const days = dayCount(today, localDay(moment))
  if (Date.parse(moment) < now) return days === 0 ? 'Earlier today' : days === -1 ? 'Yesterday' : `${-days} days ago`
  return days === 0 ? `Today at ${localTime(moment)}` : days === 1 ? 'Tomorrow' : `In ${days} days`
}
const nameOf = (library: Library, id: string | null) => library.subjects.find((subject) => subject.id === id)?.name

const FEW = 6

export function Exams() {
  const { api, library } = useStudy()
  const now = useNow(false)
  const [subject, setSubject] = useState('')
  const [failure, setFailure] = useState<string>()
  const remote = useRemote(
    useCallback(async () => {
      const [exams, assignments] = await Promise.all([api.exams(), api.assignments()])
      return { exams, assignments }
    }, [api]),
  )
  const done = async (work: Promise<void>, close?: () => void) => {
    await work
    close?.()
    remote.reload()
  }
  return (
    <div className="stack">
      <RemoteView remote={remote}>
        {({ exams, assignments }) => {
          const ofSubject = <T extends { subject_id: string | null }>(items: T[]) => items.filter((item) => !subject || item.subject_id === subject)
          const upcoming = ofSubject(exams).filter((exam) => Date.parse(exam.exam_at) >= now)
          const past = ofSubject(exams).filter((exam) => Date.parse(exam.exam_at) < now).reverse()
          const open = ofSubject(assignments).filter((item) => item.status !== 'done')
          const completed = ofSubject(assignments).filter((item) => item.status === 'done')
          const cards = (items: Exam[]) => items.map((exam) => <ExamCard key={exam.id} exam={exam} now={now} done={done} reload={remote.reload} />)
          const rows = (items: Assignment[]) => (
            <ul className="records assignments">
              {items.map((item) => (
                <AssignmentRow key={item.id} assignment={item} now={now} done={done} onFailure={setFailure} />
              ))}
            </ul>
          )
          return (
            <>
              {/* A short list needs no filter. */}
              {(subject || exams.length + assignments.length > FEW) && (
                <div className="toolbar">
                  <Filters inUse={[subject]}>
                    <label>
                      Subject
                      <select value={subject} onChange={(event) => setSubject(event.target.value)}>
                        <option value="">All</option>
                        {library.subjects.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  </Filters>
                </div>
              )}
              <div className="columns">
                <div className="stack">
                  <div className="toolbar">
                    <h2>Exams</h2>
                    <ModalButton
                      className="button primary push"
                      title="Add exam"
                      label={
                        <>
                          <Plus aria-hidden="true" />
                          Add exam
                        </>
                      }
                    >
                      {(close) => <ExamForm library={library} onSave={(input, chapters) => done(api.saveExam(input, chapters), close)} />}
                    </ModalButton>
                  </div>
                  {upcoming.length ? cards(upcoming) : <p className="muted">No upcoming exams.</p>}
                  {past.length > 0 && (
                    <FoldCard title="Past exams" hint={String(past.length)}>
                      <div className="stack">{cards(past)}</div>
                    </FoldCard>
                  )}
                </div>
                <div className="stack">
                  <div className="toolbar">
                    <h2>Assignments</h2>
                    <ModalButton
                      className="button primary push"
                      title="Add assignment"
                      label={
                        <>
                          <Plus aria-hidden="true" />
                          Add assignment
                        </>
                      }
                    >
                      {(close) => <AssignmentForm library={library} onSave={(input) => done(api.addAssignment(input), close)} />}
                    </ModalButton>
                  </div>
                  {failure && (
                    <p className="error" role="alert">
                      {failure}
                    </p>
                  )}
                  {open.length ? <Card title="To do">{rows(open)}</Card> : <p className="muted">Nothing to hand in.</p>}
                  {completed.length > 0 && (
                    <FoldCard title="Completed" hint={String(completed.length)}>
                      {rows(completed)}
                    </FoldCard>
                  )}
                </div>
              </div>
            </>
          )
        }}
      </RemoteView>
    </div>
  )
}

function ExamCard({ exam, now, done, reload }: { exam: Exam; now: number; done: (work: Promise<void>, close?: () => void) => Promise<void>; reload: () => void }) {
  const { api, library } = useStudy()
  const today = useToday()
  const progress = progressOf([exam])
  const past = Date.parse(exam.exam_at) < now
  return (
    <Card title={exam.title} aside={<strong className={past ? 'muted' : 'countdown'}>{countdown(exam.exam_at, today, now)}</strong>}>
      <p className="muted card-line">
        {[nameOf(library, exam.subject_id), `${formatDate(localDay(exam.exam_at), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}, ${localTime(exam.exam_at)}`, exam.location, exam.result && `Result ${exam.result}`]
          .filter(Boolean)
          .join(' · ')}
      </p>
      {progress.units > 0 && <Meter label="Preparation" value={`${progress.done} of ${progress.units} topics · ${progress.percent}%`} percent={progress.percent} />}
      {exam.revisions > 0 && (
        <p className="muted card-line">
          {`${exam.revisions_done} of ${exam.revisions} revision sessions done. `}
          <Link to="/study/planner">Open planner</Link>
        </p>
      )}
      {exam.notes && <p className="note">{exam.notes}</p>}
      <RowActions
        name={exam.title}
        main={
          !past && (
            <AddPlanButton
              className="button"
              label="Plan revision"
              ariaLabel={`Plan revision: ${exam.title}`}
              day={today}
              preset={{ exam_id: exam.id, subject_id: exam.subject_id, title: `Revision: ${exam.title}`.slice(0, 200), priority: 'high' }}
              onChange={reload}
            />
          )
        }
      >
        <ModalButton className="small-button" label="Edit" ariaLabel={`Edit exam: ${exam.title}`} title="Edit exam">
          {(close) => <ExamForm exam={exam} library={library} onSave={(input, chapters) => done(api.saveExam(input, chapters), close)} />}
        </ModalButton>
        <ConfirmButton
          className="small-button"
          label="Delete"
          ariaLabel={`Delete exam: ${exam.title}`}
          title="Delete exam"
          message={`${exam.title} will be deleted. Its revision sessions stay in your planner. This cannot be undone.`}
          onConfirm={() => done(api.removeExam(exam.id))}
        />
      </RowActions>
    </Card>
  )
}

function AssignmentRow({ assignment, now, done, onFailure }: { assignment: Assignment; now: number; done: (work: Promise<void>, close?: () => void) => Promise<void>; onFailure: (message?: string) => void }) {
  const { api, library } = useStudy()
  const today = useToday()
  const { title, due_at, status } = assignment
  const late = due_at !== null && status !== 'done' && Date.parse(due_at) < now
  const due = due_at ? `${late ? 'Overdue, was due' : 'Due'} ${formatDate(localDay(due_at))} at ${localTime(due_at)}${late || status === 'done' ? '' : ` (${countdown(due_at, today, now).toLowerCase()})`}` : 'No deadline'
  const change = (next: Assignment['status']) => {
    onFailure(undefined)
    done(api.updateAssignment(assignment.id, { status: next })).catch((error: unknown) => onFailure(userMessage(error)))
  }
  return (
    <li>
      <button className="check" type="button" aria-pressed={status === 'done'} aria-label={`Completed: ${title}`} onClick={() => change(status === 'done' ? 'todo' : 'done')}>
        <Check aria-hidden="true" />
      </button>
      <div>
        <strong>{title}</strong>
        <span className={late ? 'status-text late' : 'status-text'}>{[nameOf(library, assignment.subject_id), status === 'in_progress' && ASSIGNMENT_STATUSES.in_progress, due].filter(Boolean).join(' · ')}</span>
        {assignment.notes && <span className="note">{assignment.notes}</span>}
      </div>
      <RowActions name={title}>
        <select
          className="status-select"
          aria-label={`Status of ${title}`}
          value={status}
          onChange={(event) => change(event.target.value as Assignment['status'])}
        >
          {Object.entries(ASSIGNMENT_STATUSES).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <ModalButton className="small-button" label="Edit" ariaLabel={`Edit assignment: ${title}`} title="Edit assignment">
          {(close) => <AssignmentForm assignment={assignment} library={library} onSave={(input) => done(api.updateAssignment(assignment.id, input), close)} />}
        </ModalButton>
        <ConfirmButton
          className="small-button"
          label="Delete"
          ariaLabel={`Delete assignment: ${title}`}
          title="Delete assignment"
          message={`${title} will be deleted. This cannot be undone.`}
          onConfirm={() => done(api.removeAssignment(assignment.id))}
        />
      </RowActions>
    </li>
  )
}
