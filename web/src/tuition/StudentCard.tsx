import { ChevronRight } from 'lucide-react'
import type { CSSProperties } from 'react'
import { Link } from 'react-router'
import { ModalButton } from '../components/Modal'
import { formatMoney } from '../lib/format'
import type { ClassCount, Student } from './api'
import { PaymentForm } from './forms'
import { feeText } from './shared'
import { useTuition } from './TuitionLayout'

interface Props {
  student: Student
  count?: ClassCount
  owed: number
  today: string
  onChange: () => void
}

/** Where a student stands, in words, with a button to take a payment that is due. */
export function StudentCard({ student, count, owed, today, onChange }: Props) {
  const api = useTuition()
  const left = count && count.classes - count.taken
  const fee = student.monthly_fee ? formatMoney(student.monthly_fee, student.currency) : ''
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
        {owed > 0 && (
          <ModalButton className="button primary pay" label="Pay" ariaLabel={`Record payment from ${student.name}`} title={`Payment from ${student.name}`}>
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
        <ChevronRight aria-hidden="true" />
      </div>
    </li>
  )
}
