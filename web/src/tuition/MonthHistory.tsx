import { ChevronDown } from 'lucide-react'
import { Link } from 'react-router'
import { formatDate, formatMoney } from '../lib/format'
import type { Student } from './api'
import { monthName, type ClassMonth } from './months'
import { shortTime, STATUS_LABELS } from './shared'

const short = (day: string) => formatDate(day, { day: 'numeric', month: 'short' })

function period({ records, state }: ClassMonth) {
  const [first, last] = [records[0]?.class_on, records.at(-1)?.class_on]
  if (!first || !last) return 'No classes yet'
  return state === 'running' ? `Since ${short(first)}` : first === last ? short(first) : `${short(first)} to ${short(last)}`
}

/** One part for each month of classes, newest first. The one that runs now is open. */
export function MonthHistory({ months, student }: { months: ClassMonth[]; student: Student }) {
  return (
    <div className="months">
      {months.map((month) => {
        const { number, records, undated, taken, state, due } = month
        const all = state === 'earlier' ? taken + undated : taken
        const count = state === 'earlier' && all !== student.fee_classes ? `${all} ${all === 1 ? 'class' : 'classes'}` : `${all} / ${student.fee_classes}`
        const unpaid = due && due.outstanding > 0
        return (
          <details key={number} open={state === 'running'}>
            <summary>
              <span>
                <strong>{monthName(month)}</strong>
                <span className="muted">{period(month)}</span>
              </span>
              <span className="month-state">
                <strong>{count}</strong>
                {due && <span className={unpaid ? 'late' : 'muted'}>{unpaid ? `${formatMoney(due.outstanding, student.currency)} unpaid` : 'Paid'}</span>}
              </span>
              <ChevronDown aria-hidden="true" />
            </summary>
            {records.length > 0 && (
              <ul>
                {records.map((record) => (
                  <li key={record.id}>
                    <span className="place">{record.place ?? ''}</span>
                    <Link to={`/tuition/attendance?day=${record.class_on}`}>{formatDate(record.class_on)}</Link>
                    <span className="muted">{[record.starts_at && shortTime(record.starts_at), record.status !== 'present' && STATUS_LABELS[record.status]].filter(Boolean).join(' · ')}</span>
                  </li>
                ))}
              </ul>
            )}
            {undated > 0 && <p className="muted">{`${undated} more ${undated === 1 ? 'class counts' : 'classes count'} without a date: cancelled by the student, or a second one on the same day.`}</p>}
          </details>
        )
      })}
    </div>
  )
}
