import { Check } from 'lucide-react'
import { useCallback, useState } from 'react'
import { RemoteView } from '../components/RemoteView'
import { useRemote, userMessage } from '../lib/useRemote'
import type { AttendanceStatus, ClassCount, Schedule, Student } from './api'
import { everyoneOn, shortTime, STATUS_LABELS, type ClassRow } from './shared'
import { useTuition } from './TuitionLayout'

const STATUSES = Object.entries(STATUS_LABELS) as [AttendanceStatus, string][]

const countText = (count?: ClassCount) => count && `${count.taken} / ${count.classes}`

/** Every student of the day with one tick. A cancelled class and a second one are one step further away. */
export function ClassList({ day, students, schedules, onChange }: { day: string; students: Student[]; schedules: Schedule[]; onChange?: () => void }) {
  const api = useTuition()
  const records = useRemote(
    useCallback(async () => {
      const [marked, counts] = await Promise.all([api.attendanceOn(day), api.classCounts()])
      return { marked, counts: new Map(counts.map((count) => [count.student_id, count])) }
    }, [api, day]),
  )
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string>()
  const [more, setMore] = useState(false)
  /** Ticks that were just changed. They show at once, so several students can be ticked without waiting for each. */
  const [wanted, setWanted] = useState<Record<string, boolean>>({})

  const save = async (work: () => Promise<void>) => {
    setBusy(true)
    setFailure(undefined)
    try {
      await work()
      records.reload()
      onChange?.()
    } catch (error) {
      setFailure(userMessage(error))
    } finally {
      setBusy(false)
    }
  }

  const tick = async ({ key, student, starts_at, record }: ClassRow, on: boolean) => {
    const want = (value: boolean) => setWanted((all) => ({ ...all, [key]: value }))
    want(on)
    setFailure(undefined)
    try {
      if (on) await api.mark({ student_id: student.id, class_on: day, starts_at, status: 'present' })
      else if (record) await api.unmark(record.id)
      records.reload()
      onChange?.()
    } catch (error) {
      want(!on)
      setFailure(`${student.name}: ${userMessage(error)}`)
    }
  }

  return (
    <RemoteView remote={records}>
      {({ marked, counts }) => {
        const rows = everyoneOn(day, students, schedules, marked)
        // One extra class a day for each student who has a planned one.
        const others = students.filter((student) => student.active && rows.some((row) => row.student.id === student.id) && !rows.some((row) => row.student.id === student.id && !row.starts_at))
        const isOn = (row: ClassRow) => wanted[row.key] ?? row.record?.status === 'present'
        const detail = ({ starts_at, minutes, student, record }: ClassRow) =>
          [countText(counts.get(student.id)), starts_at ? shortTime(starts_at) : schedules.some((plan) => plan.student_id === student.id) && 'Extra class', minutes && `${minutes} min`, student.subject, record && record.status !== 'present' && STATUS_LABELS[record.status]]
            .filter(Boolean)
            .join(' · ')
        const total = rows.filter((row) => isOn(row) || row.record?.status === 'absent').length
        return (
          <>
            {rows.length > 0 && !more && (
              <>
                <p className="muted card-line">{total ? `${total} ${total === 1 ? 'class' : 'classes'} taken` : 'Tick everyone who had a class.'}</p>
                <ul className="records ticks">
                  {rows.map((row) => {
                    const on = isOn(row)
                    return (
                      <li key={row.key}>
                        <button
                          type="button"
                          aria-pressed={on}
                          aria-label={`Class with ${row.student.name}${row.starts_at ? ` at ${shortTime(row.starts_at)}` : ''}`}
                          disabled={on !== (row.record?.status === 'present')}
                          onClick={() => void tick(row, !on)}
                        >
                          <span className="tick" aria-hidden="true">
                            <Check />
                          </span>
                          <strong>{row.student.name}</strong>
                          <span className="muted">{detail(row)}</span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </>
            )}
            {!rows.length && <p className="muted">There is no active student on this day.</p>}
            {rows.length > 0 && more && <p className="muted card-line">A class the student cancels counts as taken. One you cancel does not.</p>}
            {rows.length > 0 && more && (
              <ul className="records">
                {rows.map(({ key, student, starts_at, minutes, record }) => (
                  <li key={key} className="class-row">
                    <div>
                      <strong>{student.name}</strong>
                      <span>{detail({ key, student, starts_at, minutes })}</span>
                    </div>
                    <div className="segments" role="group" aria-label={`Attendance for ${student.name}${starts_at ? ` at ${shortTime(starts_at)}` : ''}`}>
                      {STATUSES.map(([value, label]) => {
                        const on = record?.status === value
                        return (
                          <button
                            key={value}
                            type="button"
                            aria-pressed={on}
                            disabled={busy}
                            title={on ? 'Select again to clear' : undefined}
                            onClick={() => save(() => (on && record ? api.unmark(record.id) : api.mark({ student_id: student.id, class_on: day, starts_at, status: value })))}
                          >
                            {label}
                          </button>
                        )
                      })}
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {failure && (
              <p className="error" role="alert">
                {failure}
              </p>
            )}
            {more && others.length > 0 && (
              <label className="extra-class">
                Record an extra class for
                <select
                  value=""
                  disabled={busy}
                  onChange={(event) => {
                    const student_id = event.target.value
                    if (student_id) void save(() => api.mark({ student_id, class_on: day, starts_at: null, status: 'present' }))
                  }}
                >
                  <option value="">Choose a student</option>
                  {others.map((student) => (
                    <option key={student.id} value={student.id}>
                      {student.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {rows.length > 0 && (
              <button
                className="button spaced"
                type="button"
                onClick={() => {
                  setWanted({})
                  setMore(!more)
                }}
              >
                {more ? 'Back to ticks' : 'Mark a cancelled class'}
              </button>
            )}
          </>
        )
      }}
    </RemoteView>
  )
}
