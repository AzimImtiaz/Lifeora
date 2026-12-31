import { Download, Plus, Timer } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { DayGroups } from '../components/DayGroups'
import { Filters, RowActions } from '../components/Phone'
import { ConfirmButton, ModalButton } from '../components/Modal'
import { RemoteView } from '../components/RemoteView'
import { SubTabs } from '../components/Tabs'
import { BackLink, Card, EmptyState } from '../components/ui'
import { downloadFile, toCsv } from '../lib/csv'
import { formatDate, formatMinutes } from '../lib/format'
import { useRemote, userMessage } from '../lib/useRemote'
import { useToday } from '../lib/useToday'
import type { Session, SessionFilters } from './api'
import { SessionForm } from './forms'
import { sum } from '../lib/amounts'
import { sessionTitle } from './shared'
import { STUDY_TIME, useStudy } from './StudyLayout'

const PAGE = 50

export function Sessions() {
  const { api, library, refreshLibrary } = useStudy()
  const today = useToday()
  const [typed, setTyped] = useState('')
  const [filters, setFilters] = useState<SessionFilters>({})
  const [failure, setFailure] = useState<string>()
  const [exporting, setExporting] = useState(false)
  const limit = useRef(PAGE)

  // Waits for a pause in typing before asking the server.
  useEffect(() => {
    const timer = setTimeout(() => setFilters((current) => ((current.search ?? '') === typed.trim() ? current : { ...current, search: typed.trim() })), 300)
    return () => clearTimeout(timer)
  }, [typed])

  const remote = useRemote(
    useCallback(async () => {
      // One extra row tells whether there are more to show.
      const rows = await api.sessions(filters, limit.current + 1)
      return { sessions: rows.slice(0, limit.current), more: rows.length > limit.current }
    }, [api, filters]),
  )
  const save = async (work: Promise<void>, close?: () => void) => {
    await work
    close?.()
    remote.reload()
    refreshLibrary()
  }
  const exportCsv = async () => {
    setExporting(true)
    setFailure(undefined)
    try {
      const topics = new Map(library.topics.map((topic) => [topic.id, topic.title]))
      const rows = await api.sessions(filters)
      downloadFile(
        `lifeora-study-sessions-${today}.csv`,
        toCsv([
          ['Date', 'Subject', 'Chapter', 'Minutes', 'Break minutes', 'Topics completed', 'Notes'],
          ...rows.map((row) => [row.studied_on, row.subject_name ?? '', row.chapter_title ?? '', row.minutes, row.break_minutes, row.topic_ids.map((id) => topics.get(id) ?? '').join('; '), row.notes]),
        ]),
        'text/csv',
      )
    } catch (error) {
      setFailure(userMessage(error))
    } finally {
      setExporting(false)
    }
  }
  const filtered = Object.values(filters).some(Boolean)

  return (
    <div className="stack">
      <BackLink to="/study">Overview</BackLink>
      <SubTabs label="Study time" tabs={STUDY_TIME} />
      <div className="toolbar">
        <Filters inUse={[typed, filters.subject, filters.from, filters.to]}>
          <label>
            Search
            <input type="search" value={typed} onChange={(event) => setTyped(event.target.value)} placeholder="Subject, chapter or notes" />
          </label>
          <label>
            Subject
            <select value={filters.subject ?? ''} onChange={(event) => setFilters({ ...filters, subject: event.target.value })}>
              <option value="">All</option>
              <option value="none">No subject</option>
              {library.subjects.map((subject) => (
                <option key={subject.id} value={subject.id}>
                  {subject.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            From
            <input type="date" value={filters.from ?? ''} onChange={(event) => setFilters({ ...filters, from: event.target.value })} />
          </label>
          <label>
            To
            <input type="date" value={filters.to ?? ''} onChange={(event) => setFilters({ ...filters, to: event.target.value })} />
          </label>
          {filtered && (
            <button
              className="button"
              type="button"
              onClick={() => {
                setTyped('')
                setFilters({})
              }}
            >
              Clear filters
            </button>
          )}
          <button className="button" type="button" onClick={exportCsv} disabled={exporting || !remote.data?.sessions.length}>
            <Download aria-hidden="true" />
            Export CSV
          </button>
        </Filters>
        <ModalButton
          className="button primary push"
          title="Add study time"
          ariaLabel="Add study time"
          label={
            <>
              <Plus aria-hidden="true" />
              Add time
            </>
          }
        >
          {(close) => <SessionForm library={library} today={today} onSave={(input, topics) => save(api.saveSession(input, topics), close)} />}
        </ModalButton>
      </div>
      {failure && (
        <p className="error" role="alert">
          {failure}
        </p>
      )}
      <RemoteView remote={remote}>
        {({ sessions, more }) =>
          sessions.length ? (
            <Card title={filtered ? 'Matching sessions' : 'All sessions'} aside={<span className="muted">{more ? `Latest ${sessions.length}` : `${sessions.length} ${sessions.length === 1 ? 'session' : 'sessions'}`}</span>}>
              <DayGroups items={sessions} more={more} dayOf={(session) => session.studied_on} totalOf={(items) => formatMinutes(sum(items.map((session) => session.minutes)))}>
                {(session) => <SessionRow key={session.id} session={session} save={save} />}
              </DayGroups>
              {more && (
                <button
                  className="button"
                  type="button"
                  onClick={() => {
                    limit.current += PAGE
                    remote.reload()
                  }}
                >
                  Show more
                </button>
              )}
            </Card>
          ) : (
            <EmptyState icon={Timer} title={filtered ? 'No matching sessions' : 'No sessions yet'}>
              {filtered ? 'Change or clear the filters.' : 'Use the timer, or add study time by hand.'}
            </EmptyState>
          )
        }
      </RemoteView>
    </div>
  )
}

function SessionRow({ session, save }: { session: Session; save: (work: Promise<void>, close?: () => void) => Promise<void> }) {
  const { api, library } = useStudy()
  const today = useToday()
  const title = sessionTitle(session)
  const date = formatDate(session.studied_on)
  const name = `${title}, ${date}`
  const topics = session.topic_ids.length
  const detail = [session.break_minutes > 0 && `${formatMinutes(session.break_minutes)} break`, topics > 0 && `${topics} ${topics === 1 ? 'topic' : 'topics'} completed`].filter(Boolean).join(' · ')
  return (
    <li>
      <div>
        <strong>{title}</strong>
        {detail && <span>{detail}</span>}
        {session.notes && <span className="note">{session.notes}</span>}
      </div>
      <span className="amount">{formatMinutes(session.minutes)}</span>
      <RowActions name={name}>
        <ModalButton className="small-button" label="Edit" ariaLabel={`Edit session: ${name}`} title="Edit session">
          {(close) => <SessionForm session={session} library={library} today={today} onSave={(input, completed) => save(api.saveSession(input, completed), close)} />}
        </ModalButton>
        <ConfirmButton
          className="small-button"
          label="Delete"
          ariaLabel={`Delete session: ${name}`}
          title="Delete session"
          message={`${formatMinutes(session.minutes)} of ${title} on ${date} will be deleted. Completed topics stay completed. This cannot be undone.`}
          onConfirm={() => save(api.removeSession(session.id))}
        />
      </RowActions>
    </li>
  )
}
