import { useCallback, useState } from 'react'
import { RemoteView } from '../components/RemoteView'
import { useRemote, userMessage } from '../lib/useRemote'
import type { AttendanceStatus, Schedule, Student } from './api'
import { classesOn, shortTime } from './shared'
import { useTuition } from './TuitionLayout'

const STATUSES: { value: AttendanceStatus; label: string }[] = [
  { value: 'present', label: 'Present' },
  { value: 'absent', label: 'Absent' },
  { value: 'cancelled', label: 'Cancelled' },
]

export function ClassList({ day, students, schedules, allowExtra = false }: { day: string; students: Student[]; schedules: Schedule[]; allowExtra?: boolean }) {
  const api = useTuition()
  const records = useRemote(useCallback(() => api.attendanceOn(day), [api, day]))
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string>()

  const save = async (work: () => Promise<void>) => {
    setBusy(true)
    setFailure(undefined)
    try {
      await work()
      records.reload()
    } catch (error) {
      setFailure(userMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <RemoteView remote={records}>
      {(marked) => {
        const rows = classesOn(day, students, schedules, marked)
        // One extra class a day for each student, next to the planned ones.
        const others = students.filter((student) => student.active && !rows.some((row) => row.student.id === student.id && !row.starts_at))
        return (
          <>
            {rows.length ? (
              <ul className="records">
                {rows.map(({ key, student, starts_at, minutes, record }) => (
                  <li key={key} className="class-row">
                    <div>
                      <strong>{student.name}</strong>
                      <span>{[starts_at ? shortTime(starts_at) : 'Extra class', minutes && `${minutes} min`, student.subject].filter(Boolean).join(' · ')}</span>
                    </div>
                    <div className="segments" role="group" aria-label={`Attendance for ${student.name}${starts_at ? ` at ${shortTime(starts_at)}` : ''}`}>
                      {STATUSES.map(({ value, label }) => {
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
            ) : (
              <p className="muted">No classes are scheduled.</p>
            )}
            {failure && (
              <p className="error" role="alert">
                {failure}
              </p>
            )}
            {allowExtra && others.length > 0 && (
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
          </>
        )
      }}
    </RemoteView>
  )
}
