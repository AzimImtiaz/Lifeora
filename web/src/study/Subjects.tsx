import { BookOpen, Plus } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { ModalButton } from '../components/Modal'
import { Filters } from '../components/Phone'
import { Card, EmptyState, Meter } from '../components/ui'
import { SubjectForm } from './forms'
import { progressOf } from './shared'
import { useStudy } from './StudyLayout'

export function Subjects() {
  const { api, library, refreshLibrary } = useStudy()
  const { subjects, chapters } = library
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const [semester, setSemester] = useState('')
  const [show, setShow] = useState('active')
  const semesters = [...new Set(subjects.flatMap((subject) => subject.semester ?? []))].sort()
  const term = search.trim().toLowerCase()
  const found = subjects.filter(
    (subject) =>
      (show === 'all' || subject.archived === (show === 'archived')) &&
      (!semester || subject.semester === semester) &&
      [subject.name, subject.code, subject.description].some((text) => text?.toLowerCase().includes(term)),
  )
  return (
    <div className="stack">
      <div className="toolbar">
        <Filters inUse={[search, semester, show !== 'active' && show]}>
          <label>
            Search
            <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name or course code" />
          </label>
          {semesters.length > 0 && (
            <label>
              Semester
              <select value={semester} onChange={(event) => setSemester(event.target.value)}>
                <option value="">All</option>
                {semesters.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </label>
          )}
          <label>
            Show
            <select value={show} onChange={(event) => setShow(event.target.value)}>
              <option value="active">Active</option>
              <option value="archived">Archived</option>
              <option value="all">All</option>
            </select>
          </label>
        </Filters>
        <ModalButton
          className="button primary push"
          title="Add subject"
          label={
            <>
              <Plus aria-hidden="true" />
              Add subject
            </>
          }
        >
          {() => (
            <SubjectForm
              onSave={async (input) => {
                const id = await api.addSubject(input)
                refreshLibrary()
                await navigate(`/study/subjects/${id}`)
              }}
            />
          )}
        </ModalButton>
      </div>
      {found.length ? (
        <div className="card-grid">
          {found.map((subject) => {
            const progress = progressOf(chapters.filter((chapter) => chapter.subject_id === subject.id))
            return (
              <Card key={subject.id} title={subject.name} aside={<Link to={`/study/subjects/${subject.id}`} aria-label={`Open ${subject.name}`}>Open</Link>}>
                <p className="muted card-line">{[subject.code, subject.semester, subject.target_grade && `Target ${subject.target_grade}`, subject.archived && 'Archived'].filter(Boolean).join(' · ') || 'No course details yet'}</p>
                <Meter label="Progress" value={progress.units ? `${progress.done} of ${progress.units} · ${progress.percent}%` : 'No chapters yet'} percent={progress.percent} />
              </Card>
            )
          })}
        </div>
      ) : (
        <EmptyState icon={BookOpen} title={subjects.length ? 'No matching subjects' : 'No subjects yet'}>
          {subjects.length ? 'Try another search, or show archived subjects.' : 'Add a subject, then its chapters and topics, to track your progress.'}
        </EmptyState>
      )}
    </div>
  )
}
