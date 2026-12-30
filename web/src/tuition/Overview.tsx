import { GraduationCap } from 'lucide-react'
import { useCallback } from 'react'
import { Link } from 'react-router'
import { RemoteView } from '../components/RemoteView'
import { Card, EmptyState } from '../components/ui'
import { useRemote } from '../lib/useRemote'
import { useToday } from '../lib/useToday'
import { ClassList } from './ClassList'
import { formatMonth, formatTotals, monthOf } from '../lib/amounts'
import { DueList } from './fees-ui'
import { useTuition } from './TuitionLayout'

export function TuitionOverview() {
  const api = useTuition()
  const today = useToday()
  const month = monthOf(today)
  const remote = useRemote(
    useCallback(async () => {
      const [students, schedules, unpaid, payments] = await Promise.all([api.students(), api.schedules(), api.unpaidDues(), api.payments(month)])
      return { students, schedules, unpaid, payments }
    }, [api, month]),
  )
  return (
    <RemoteView remote={remote}>
      {({ students, schedules, unpaid, payments }) => {
        if (!students.length) {
          return (
            <EmptyState icon={GraduationCap} title="No students yet">
              <Link to="/tuition/students">Add your first student</Link> to plan classes and track fees.
            </EmptyState>
          )
        }
        const byId = new Map(students.map((student) => [student.id, student]))
        const currencyOf = (id: string) => byId.get(id)?.currency ?? 'BDT'
        const overdue = unpaid.filter((due) => due.due_on && due.due_on < today)
        const fallback = students[0]?.currency
        return (
          <div className="stack">
            <div className="columns">
              <Card title="Classes today" aside={<Link to="/tuition/attendance">Other days</Link>}>
                <ClassList day={today} students={students} schedules={schedules} onChange={remote.reload} />
              </Card>
              <Card title="Unpaid fees" aside={<Link to="/tuition/fees">All fees</Link>}>
                {unpaid.length ? (
                  <>
                    <DueList short dues={unpaid.slice(0, 6)} byId={byId} today={today} onChange={remote.reload} />
                    {unpaid.length > 6 && <p className="muted">{`And ${unpaid.length - 6} more under Fees.`}</p>}
                  </>
                ) : (
                  <p className="muted">Nothing is unpaid.</p>
                )}
              </Card>
            </div>
            <Card title={formatMonth(month)}>
              <dl className="summary">
                <div>
                  <dt>Received</dt>
                  <dd>{formatTotals(payments.map((p) => ({ currency: currencyOf(p.student_id), amount: p.amount })), fallback)}</dd>
                </div>
                <div>
                  <dt>Unpaid, all months</dt>
                  <dd>{formatTotals(unpaid.map((d) => ({ currency: currencyOf(d.student_id), amount: d.outstanding })), fallback)}</dd>
                </div>
                <div>
                  <dt>Overdue fees</dt>
                  <dd>{overdue.length}</dd>
                </div>
                <div>
                  <dt>Active students</dt>
                  <dd>{students.filter((student) => student.active).length}</dd>
                </div>
              </dl>
            </Card>
          </div>
        )
      }}
    </RemoteView>
  )
}
