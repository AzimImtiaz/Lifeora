import { ArrowLeft } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { RowActions } from '../components/Phone'
import { ConfirmButton, ModalButton } from '../components/Modal'
import { Card, EmptyState, Meter } from '../components/ui'
import { userMessage } from '../lib/useRemote'
import type { Chapter, Status, Subject, Topic } from './api'
import { SubjectForm, TitleForm, TopicsForm } from './forms'
import { STATUSES, progressOf } from './shared'
import { useStudy } from './StudyLayout'

export function SubjectPage() {
  const { library } = useStudy()
  const { subjectId } = useParams()
  const subject = library.subjects.find((item) => item.id === subjectId)
  return (
    <div className="stack">
      <Link to="/study/subjects" className="back-link">
        <ArrowLeft aria-hidden="true" />
        All subjects
      </Link>
      {subject ? (
        <Details subject={subject} />
      ) : (
        <EmptyState icon={ArrowLeft} title="Subject not found">
          The subject may have been deleted.
        </EmptyState>
      )}
    </div>
  )
}

const nextPosition = (items: { position: number }[]) => Math.max(0, ...items.map((item) => item.position + 1))

function Details({ subject }: { subject: Subject }) {
  const { api, library, refreshLibrary } = useStudy()
  const navigate = useNavigate()
  const [failure, setFailure] = useState<string>()
  const chapters = library.chapters.filter((chapter) => chapter.subject_id === subject.id)
  const progress = progressOf(chapters)
  const finished = chapters.filter((chapter) => chapter.status === 'done').length
  const done = async (work: Promise<unknown>, close?: () => void) => {
    await work
    close?.()
    refreshLibrary()
  }
  const quick = async (work: Promise<void>) => {
    setFailure(undefined)
    try {
      await done(work)
    } catch (error) {
      setFailure(userMessage(error))
    }
  }
  const details: [string, string | null][] = [
    ['Course code', subject.code],
    ['Semester', subject.semester],
    ['Target grade', subject.target_grade],
    ['Chapters completed', chapters.length ? `${finished} of ${chapters.length}` : null],
  ]

  return (
    <>
      <div className="section-head">
        <h2>
          {subject.name}
          {subject.archived && <span className="muted"> (archived)</span>}
        </h2>
        <div className="actions">
          <ModalButton label="Edit" title="Edit subject">
            {(close) => <SubjectForm subject={subject} onSave={(input) => done(api.updateSubject(subject.id, input), close)} />}
          </ModalButton>
          <ConfirmButton
            label={subject.archived ? 'Restore' : 'Archive'}
            title={subject.archived ? 'Restore subject' : 'Archive subject'}
            message={subject.archived ? `${subject.name} will be offered for new plans and sessions again.` : `${subject.name} will no longer be offered for new plans and sessions. Nothing is deleted.`}
            onConfirm={() => done(api.updateSubject(subject.id, { archived: !subject.archived }))}
          />
          <ConfirmButton
            label="Delete"
            className="button danger"
            title="Delete subject"
            message={`${subject.name} and its chapters, topics and notes will be deleted. Study sessions, plans, exams and assignments are kept without a subject. This cannot be undone.`}
            onConfirm={async () => {
              await done(api.removeSubject(subject.id))
              await navigate('/study/subjects', { replace: true })
            }}
          />
        </div>
      </div>

      <Card title="Progress">
        <Meter label="Topics and chapters completed" value={progress.units ? `${progress.done} of ${progress.units} · ${progress.percent}%` : 'No chapters yet'} percent={progress.percent} />
        {(subject.description || details.some(([, value]) => value)) && (
          <dl className="summary details spaced">
            {details.map(
              ([label, value]) =>
                value && (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ),
            )}
            {subject.description && (
              <div>
                <dt>Description</dt>
                <dd>{subject.description}</dd>
              </div>
            )}
          </dl>
        )}
      </Card>

      <div className="toolbar">
        <h2>Chapters</h2>
        <ModalButton className="button primary push" label="Add chapter" title="Add chapter">
          {(close) => <TitleForm label="Add chapter" onSave={(input) => done(api.addChapter({ ...input, subject_id: subject.id, position: nextPosition(chapters) }), close)} />}
        </ModalButton>
      </div>
      {failure && (
        <p className="error" role="alert">
          {failure}
        </p>
      )}
      {chapters.length ? (
        chapters.map((chapter) => <ChapterCard key={chapter.id} chapter={chapter} topics={library.topics.filter((topic) => topic.chapter_id === chapter.id)} done={done} quick={quick} />)
      ) : (
        <p className="muted">No chapters yet. Add one, then list the topics you need to cover.</p>
      )}
    </>
  )
}

function StatusSelect({ label, value, onChange }: { label: string; value: Status; onChange: (status: Status) => void }) {
  return (
    <select className={`status-select ${value}`} aria-label={label} value={value} onChange={(event) => onChange(event.target.value as Status)}>
      {Object.entries(STATUSES).map(([status, text]) => (
        <option key={status} value={status}>
          {text}
        </option>
      ))}
    </select>
  )
}

function ChapterCard({ chapter, topics, done, quick }: { chapter: Chapter; topics: Topic[]; done: (work: Promise<unknown>, close?: () => void) => Promise<void>; quick: (work: Promise<void>) => Promise<void> }) {
  const { api } = useStudy()
  const { percent } = progressOf([chapter])
  return (
    <Card
      title={chapter.title}
      aside={
        <div className="actions">
          <ModalButton className="small-button" label="Add topics" ariaLabel={`Add topics: ${chapter.title}`} title={`Topics for ${chapter.title}`}>
            {(close) => (
              <TopicsForm onSave={(titles) => done(api.addTopics(titles.map((title, index) => ({ chapter_id: chapter.id, title, position: nextPosition(topics) + index }))), close)} />
            )}
          </ModalButton>
          <ModalButton className="small-button" label="Edit" ariaLabel={`Edit chapter: ${chapter.title}`} title="Edit chapter">
            {(close) => <TitleForm item={chapter} label="Save chapter" onSave={(input) => done(api.updateChapter(chapter.id, input), close)} />}
          </ModalButton>
          <ConfirmButton
            className="small-button"
            label="Delete"
            ariaLabel={`Delete chapter: ${chapter.title}`}
            title="Delete chapter"
            message={`${chapter.title} and its topics and notes will be deleted. Study sessions and plans are kept. This cannot be undone.`}
            onConfirm={() => done(api.removeChapter(chapter.id))}
          />
        </div>
      }
    >
      {topics.length ? (
        <Meter label={STATUSES[chapter.status]} value={`${chapter.units_done} of ${chapter.units} topics · ${percent}%`} percent={percent} />
      ) : (
        <StatusSelect label={`Status of ${chapter.title}`} value={chapter.status} onChange={(status) => void quick(api.updateChapter(chapter.id, { status }))} />
      )}
      {chapter.notes && <p className="note">{chapter.notes}</p>}
      {topics.length > 0 && (
        <ul className="records spaced">
          {topics.map((topic) => (
            <li key={topic.id}>
              <div>
                <strong>{topic.title}</strong>
                {topic.notes && <span className="note">{topic.notes}</span>}
              </div>
              <RowActions
                name={topic.title}
                main={
                  <StatusSelect label={`Status of ${topic.title}`} value={topic.status} onChange={(status) => void quick(api.updateTopic(topic.id, { status }))} />
                }
              >
                <ModalButton className="small-button" label="Edit" ariaLabel={`Edit topic: ${topic.title}`} title="Edit topic">
                  {(close) => <TitleForm item={topic} label="Save topic" onSave={(input) => done(api.updateTopic(topic.id, input), close)} />}
                </ModalButton>
                <ConfirmButton
                  className="small-button"
                  label="Delete"
                  ariaLabel={`Delete topic: ${topic.title}`}
                  title="Delete topic"
                  message={`${topic.title} and its notes will be deleted. This cannot be undone.`}
                  onConfirm={() => done(api.removeTopic(topic.id))}
                />
              </RowActions>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
