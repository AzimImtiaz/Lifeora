import { Check, ChevronRight } from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import { Link } from 'react-router'
import { ModalButton } from '../components/Modal'
import { Failure } from '../components/ui'
import { formatMoney } from '../lib/format'
import { userMessage } from '../lib/useRemote'
import type { ClassCount, Student } from './api'
import { PaymentForm } from './forms'
import { feeText, STATUS_LABELS, type ClassRow } from './shared'
import { useTuition } from './TuitionLayout'

interface Props {
  student: Student
  count?: ClassCount
  owed: number
  /** The classes the student can have today. */
  classes: ClassRow[]
  today: string
  onChange: () => void
}

/** Where a student stands, in words, with what is done most: tick today's class and take a payment. */
export function StudentCard({ student, count, owed, classes, today, onChange }: Props) {
  const api = useTuition()
  const [wanted, setWanted] = useState<boolean>()
  const [failure, setFailure] = useState<string>()
  const row = classes[0]
  const saved = row?.record?.status === 'present'
  const on = wanted ?? saved
  // Several classes on one day, or a cancelled one, need the page that shows each of them.
  const simple = classes.length === 1 && (!row?.record || saved)
  const left = count && count.classes - count.taken
  const fee = student.monthly_fee ? formatMoney(student.monthly_fee, student.currency) : ''

  const tick = async () => {
    if (!row) return
    setWanted(!on)
    setFailure(undefined)
    try {
      if (!on) await api.mark({ student_id: student.id, class_on: today, starts_at: row.starts_at, status: 'present' })
      else if (row.record) await api.unmark(row.record.id)
      onChange()
    } catch (error) {
      setWanted(on)
      setFailure(userMessage(error))
    }
  }
  return (
    <li className="card student-card">
      <div className="student-top">
        {count && (
          <span className="student-ring" style={{ '--part': `${(count.taken / count.classes) * 100}%` } as CSSProperties} aria-hidden="true">
            <strong>{count.taken}</strong>
            <span>{`of ${count.classes}`}</span>
          </span>
        )}
        <div>
          <Link to={`/tuition/students/${student.id}`}>
            <strong>{student.name}</strong>
          </Link>
          {count && <span className="sr-only">{`${count.taken} of ${count.classes} classes taken`}</span>}
          {count ? <span>{`${left} ${left === 1 ? 'class' : 'classes'} left${fee && `, then ${fee}`}`}</span> : <span>{feeText(student) || 'No fee set'}</span>}
          {student.subject && <span>{student.subject}</span>}
          <span className={owed > 0 ? 'student-owed' : undefined}>
            {student.active ? '' : 'Archived, '}
            {owed > 0 ? `${formatMoney(owed, student.currency)} unpaid` : owed < 0 ? `${formatMoney(-owed, student.currency)} in advance` : 'Nothing unpaid'}
          </span>
        </div>
        <ChevronRight aria-hidden="true" />
      </div>
      {(row || owed > 0) && (
        <div className="student-actions">
          {row && simple && (
            <button type="button" className="button student-today" aria-pressed={on} aria-label={`Class today with ${student.name}`} disabled={on !== saved} onClick={() => void tick()}>
              <Check aria-hidden="true" />
              {on ? 'Class taken today' : 'Tick class today'}
            </button>
          )}
          {row && !simple && (
            <Link className="button" to="/tuition/attendance">
              {classes.length > 1 ? `${classes.length} classes today` : `Today: ${STATUS_LABELS[row.record?.status ?? 'present']}`}
            </Link>
          )}
          {owed > 0 && (
            <ModalButton className="button primary" label="Pay" ariaLabel={`Record payment from ${student.name}`} title={`Payment from ${student.name}`}>
              {(close) => (
                <PaymentForm
                  students={[student]}
                  amount={owed}
                  today={today}
                  onSave={async (input) => {
                    await api.addPayment(input)
                    close()
                    onChange()
                  }}
                />
              )}
            </ModalButton>
          )}
        </div>
      )}
      <Failure>{failure}</Failure>
    </li>
  )
}
