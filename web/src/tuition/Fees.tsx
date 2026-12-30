import { useCallback, useState } from 'react'
import { ModalButton } from '../components/Modal'
import { RemoteView } from '../components/RemoteView'
import { Card } from '../components/ui'
import { useRemote, userMessage } from '../lib/useRemote'
import { useToday } from '../lib/useToday'
import { DueList, PaymentList } from './fees-ui'
import { PaymentForm } from './forms'
import { formatMonth, monthOf } from '../lib/amounts'
import { useTuition } from './TuitionLayout'

export function Fees() {
  const api = useTuition()
  const today = useToday()
  const [month, setMonth] = useState(() => monthOf(today))
  const [charging, setCharging] = useState(false)
  const [notice, setNotice] = useState<{ month: string; text: string; failed?: boolean }>()
  const remote = useRemote(
    useCallback(async () => {
      const [students, dues, unpaid, payments] = await Promise.all([api.students(), api.dues(month), api.unpaidDues(), api.payments(month)])
      return { students, dues, payments, earlier: unpaid.filter((due) => due.month < month) }
    }, [api, month]),
  )

  const charge = async () => {
    setCharging(true)
    try {
      const added = await api.chargeMonth(month)
      setNotice({ month, text: added ? `${added} ${added === 1 ? 'fee' : 'fees'} added.` : 'Every active student with a monthly fee is already charged for this month.' })
      remote.reload()
    } catch (error) {
      setNotice({ month, text: userMessage(error), failed: true })
    } finally {
      setCharging(false)
    }
  }

  const active = remote.data?.students.filter((student) => student.active) ?? []
  /** Nobody pays by the month, so there is nothing to charge by hand. */
  const byClass = active.length > 0 && active.every((student) => student.fee_classes)

  return (
    <div className="stack">
      <div className="toolbar">
        <label>
          Month
          <input type="month" value={month.slice(0, 7)} onChange={(event) => /^\d{4}-\d{2}$/.test(event.target.value) && setMonth(`${event.target.value}-01`)} />
        </label>
        {!byClass && (
          <button className="button" type="button" onClick={charge} disabled={charging}>
            Charge monthly fees
          </button>
        )}
        {remote.data && remote.data.students.length > 0 && (
          <ModalButton className="button primary push" label="Record payment" title="Record payment">
            {(close) => (
              <PaymentForm
                students={[...(remote.data?.students ?? [])].sort((a, b) => Number(b.active) - Number(a.active))}
                today={today}
                onSave={async (input) => {
                  await api.addPayment(input)
                  close()
                  remote.reload()
                }}
              />
            )}
          </ModalButton>
        )}
      </div>
      {notice?.month === month && (
        <p className={notice.failed ? 'error' : 'notice'} role={notice.failed ? 'alert' : 'status'}>
          {notice.text}
        </p>
      )}
      <RemoteView remote={remote}>
        {({ students, dues, payments, earlier }) => {
          const byId = new Map(students.map((student) => [student.id, student]))
          const nameOf = (id: string) => byId.get(id)?.name ?? ''
          const sorted = [...dues].sort((a, b) => nameOf(a.student_id).localeCompare(nameOf(b.student_id)))
          const shared = { byId, today, onChange: remote.reload }
          return (
            <>
              <Card title={`Fees for ${formatMonth(month)}`}>
                {sorted.length ? <DueList dues={sorted} {...shared} /> : <p className="muted">{byClass ? 'No fees in this month. One is added when a student completes their classes.' : 'No fees for this month yet. “Charge monthly fees” adds one for each active student with a monthly fee.'}</p>}
              </Card>
              {earlier.length > 0 && (
                <Card title="Still unpaid from earlier months">
                  <DueList dues={earlier} {...shared} />
                </Card>
              )}
              <Card title={`Payments received in ${formatMonth(month)}`}>
                {payments.length ? <PaymentList payments={payments} {...shared} /> : <p className="muted">No payments in this month.</p>}
              </Card>
            </>
          )
        }}
      </RemoteView>
    </div>
  )
}
