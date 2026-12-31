import { Link } from 'react-router'
import { RowActions } from '../components/Phone'
import { ConfirmButton, ModalButton } from '../components/Modal'
import { formatDate, formatMoney } from '../lib/format'
import type { Due, Payment, Student } from './api'
import { DueForm, PaymentForm } from './forms'
import { PAYMENT_METHODS } from '../lib/amounts'
import { dueName } from './shared'
import { useTuition } from './TuitionLayout'

interface ListProps {
  byId: Map<string, Student>
  today: string
  onChange: () => void
  /** Leaves out the name on a page about one student. */
  single?: boolean
}

function statusOf(due: Due, today: string, currency: string) {
  if (due.outstanding <= 0) return { late: false, text: 'Paid' }
  const late = due.due_on !== null && due.due_on < today
  const part = due.paid > 0 ? `${formatMoney(due.paid, currency)} paid` : 'Unpaid'
  const date = due.due_on && `${late ? 'overdue since' : 'due'} ${formatDate(due.due_on, { day: 'numeric', month: 'short' })}`
  return { late, text: [part, date].filter(Boolean).join(', ') }
}

/** `short` leaves only Pay, and leads to the student for the rest. */
export function DueList({ dues, byId, today, onChange, single, short }: ListProps & { dues: Due[]; short?: boolean }) {
  const api = useTuition()
  return (
    <ul className="records">
      {dues.map((due) => {
        const student = byId.get(due.student_id)
        if (!student) return null
        const { late, text } = statusOf(due, today, student.currency)
        const name = `${student.name}, ${dueName(due)}`
        return (
          <li key={due.id}>
            <div>
              {short ? (
                <Link className="plain-name" to={`/tuition/students/${student.id}`}>
                  <strong>{student.name}</strong>
                </Link>
              ) : (
                <strong>{single ? dueName(due) : student.name}</strong>
              )}
              <span className={late ? 'status-text late' : 'status-text'}>{single ? text : `${dueName(due)} · ${text}`}</span>
            </div>
            <span className="amount">{formatMoney(short ? due.outstanding : due.amount, student.currency)}</span>
            <div className="actions">
              {due.outstanding > 0 && (
                <ModalButton className="button primary pay" label="Pay" ariaLabel={`Record payment: ${name}`} title={`Payment from ${student.name}`}>
                  {(close) => (
                    <PaymentForm
                      students={[student]}
                      amount={due.outstanding}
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
              {!short && (
                <ModalButton className="small-button" label="Edit" ariaLabel={`Edit fee: ${name}`} title={`Fee for ${dueName(due)}`}>
                  {(close) => (
                    <DueForm
                      due={due}
                      student={student}
                      today={today}
                      onSave={async ({ amount, due_on }) => {
                        await api.updateDue(due.id, { amount, due_on })
                        close()
                        onChange()
                      }}
                    />
                  )}
                </ModalButton>
              )}
              {/* The fee of a round follows the classes, so it goes when a class is taken back. */}
              {!short && !due.classes && (
                <ConfirmButton
                  className="small-button"
                  label="Delete"
                  ariaLabel={`Delete fee: ${name}`}
                  title="Delete fee"
                  message={`${student.name} will no longer owe a fee for ${dueName(due)}. Payments are kept.`}
                  onConfirm={async () => {
                    await api.removeDue(due.id)
                    onChange()
                  }}
                />
              )}
            </div>
          </li>
        )
      })}
    </ul>
  )
}

export function PaymentList({ payments, byId, today, onChange, single }: ListProps & { payments: Payment[] }) {
  const api = useTuition()
  return (
    <ul className="records">
      {payments.map((payment) => {
        const student = byId.get(payment.student_id)
        if (!student) return null
        const date = formatDate(payment.paid_on)
        const name = `${student.name}, ${date}`
        return (
          <li key={payment.id}>
            <div>
              <strong>{single ? date : student.name}</strong>
              <span>{[!single && date, payment.payment_method && PAYMENT_METHODS[payment.payment_method], payment.notes].filter(Boolean).join(' · ')}</span>
            </div>
            <span className="amount">{formatMoney(payment.amount, student.currency)}</span>
            <RowActions name={name}>
              <ModalButton className="small-button" label="Edit" ariaLabel={`Edit payment: ${name}`} title={`Payment from ${student.name}`}>
                {(close) => (
                  <PaymentForm
                    students={[student]}
                    payment={payment}
                    today={today}
                    onSave={async ({ amount, paid_on, payment_method, notes }) => {
                      await api.updatePayment(payment.id, { amount, paid_on, payment_method, notes })
                      close()
                      onChange()
                    }}
                  />
                )}
              </ModalButton>
              <ConfirmButton
                className="small-button"
                label="Delete"
                ariaLabel={`Delete payment: ${name}`}
                title="Delete payment"
                message={`The payment of ${formatMoney(payment.amount, student.currency)} and its income entry in Money will be deleted. This cannot be undone.`}
                onConfirm={async () => {
                  await api.removePayment(payment.id)
                  onChange()
                }}
              />
            </RowActions>
          </li>
        )
      })}
    </ul>
  )
}
