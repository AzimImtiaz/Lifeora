import { ArrowLeft } from 'lucide-react'
import { useCallback } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { RowActions } from '../components/Phone'
import { ConfirmButton, ModalButton } from '../components/Modal'
import { RemoteView } from '../components/RemoteView'
import { Card, EmptyState } from '../components/ui'
import { formatDate, formatMoney } from '../lib/format'
import { useRemote } from '../lib/useRemote'
import { useToday } from '../lib/useToday'
import type { Attendance, ClassCount, Due, Payment, Schedule, Student } from './api'
import { MonthHistory } from './MonthHistory'
import { classMonths, monthName } from './months'
import { DueList, PaymentList } from './fees-ui'
import { DueForm, NotesForm, PaymentForm, ScheduleForm, StudentForm } from './forms'
import { STATUS_LABELS, WEEKDAYS, feeText, shortTime } from './shared'
import { sum } from '../lib/amounts'
import { useTuition } from './TuitionLayout'

interface StudentData {
  student: Student
  schedules: Schedule[]
  attendance: Attendance[]
  dues: Due[]
  payments: Payment[]
  count?: ClassCount
}

export function StudentPage() {
  const api = useTuition()
  const { studentId = '' } = useParams()
  const remote = useRemote(
    useCallback(async (): Promise<StudentData | null> => {
      if (!/^[0-9a-f-]{36}$/i.test(studentId)) return null
      const [student, schedules, attendance, dues, payments, counts] = await Promise.all([
        api.student(studentId),
        api.schedules(),
        api.attendanceOf(studentId),
        api.duesOf(studentId),
        api.paymentsOf(studentId),
        api.classCounts(),
      ])
      return student && { student, schedules: schedules.filter((s) => s.student_id === studentId), attendance, dues, payments, count: counts.find((count) => count.student_id === studentId) }
    }, [api, studentId]),
  )
  return (
    <div className="stack">
      <Link to="/tuition/students" className="back-link">
        <ArrowLeft aria-hidden="true" />
        All students
      </Link>
      <RemoteView remote={remote}>
        {(data) =>
          data ? (
            <Profile {...data} onChange={remote.reload} />
          ) : (
            <EmptyState icon={ArrowLeft} title="Student not found">
              The student may have been deleted.
            </EmptyState>
          )
        }
      </RemoteView>
    </div>
  )
}

function Profile({ student, schedules, attendance, dues, payments, count, onChange }: StudentData & { onChange: () => void }) {
  const api = useTuition()
  const navigate = useNavigate()
  const today = useToday()
  const byId = new Map([[student.id, student]])
  const balance = sum([...dues.map((d) => d.amount), ...payments.map((p) => -p.amount)])
  const held = attendance.filter((a) => a.status !== 'cancelled')
  const present = held.filter((a) => a.status === 'present').length
  const done = async (work: Promise<unknown>, close?: () => void) => {
    await work
    close?.()
    onChange()
  }
  const months = classMonths(student, attendance, dues)
  const details: [string, string | null][] = [
    ['Subject', student.subject],
    ['Phone', student.phone],
    ['Email', student.email],
    ['Guardian', [student.guardian_name, student.guardian_phone].filter(Boolean).join(', ') || null],
    ['Address', student.address],
    [student.fee_classes ? 'Fee' : 'Monthly fee', student.monthly_fee ? (student.fee_classes ? feeText(student) || null : `${formatMoney(student.monthly_fee, student.currency)}, due on day ${student.fee_due_day}`) : null],
    ['Joined', student.joined_on && formatDate(student.joined_on)],
  ]
  const filled = details.filter(([, value]) => value)

  return (
    <>
      <div className="section-head">
        <h2>
          {student.name}
          {!student.active && <span className="muted"> (archived)</span>}
        </h2>
        <div className="actions">
          <ModalButton label="Edit" title="Edit student">
            {(close) => (
              <StudentForm student={student} currency={student.currency} today={today} currencyLocked={dues.length + payments.length > 0} onSave={(input) => done(api.updateStudent(student.id, input), close)} />
            )}
          </ModalButton>
        </div>
      </div>

      <Card title="Summary">
        <dl className="summary">
          {count && (
            <div>
              <dt>{months[0] ? monthName(months[0]) : 'Classes'}</dt>
              <dd>{`${count.taken} / ${count.classes}`}</dd>
            </div>
          )}
          <div>
            <dt>{balance < 0 ? 'Paid in advance' : 'Unpaid'}</dt>
            <dd>{formatMoney(Math.abs(balance), student.currency)}</dd>
          </div>
          <div>
            <dt>Received in total</dt>
            <dd>{formatMoney(sum(payments.map((p) => p.amount)), student.currency)}</dd>
          </div>
          <div>
            <dt>Attendance</dt>
            <dd>{held.length ? `${Math.round((present / held.length) * 100)}%` : 'None yet'}</dd>
          </div>
        </dl>
        {balance > 0 && (
          <ModalButton className="button primary spaced" label="Record payment" title={`Payment from ${student.name}`}>
            {(close) => <PaymentForm students={[student]} amount={balance} today={today} onSave={(input) => done(api.addPayment(input), close)} />}
          </ModalButton>
        )}
      </Card>

      <div className="columns">
        <Card title="Attendance history" aside={held.length > 0 && <span className="muted">{`${present} of ${held.length} attended`}</span>}>
          {months.length ? (
            <MonthHistory months={months} student={student} />
          ) : attendance.length ? (
            <ul className="records">
              {attendance.slice(0, 30).map((record) => (
                <li key={record.id}>
                  <div>
                    <Link to={`/tuition/attendance?day=${record.class_on}`}>
                      <strong>{formatDate(record.class_on)}</strong>
                    </Link>
                    <span>{record.starts_at ? shortTime(record.starts_at) : 'Extra class'}</span>
                  </div>
                  <span className={record.status === 'absent' ? 'status-text late' : 'status-text'}>{STATUS_LABELS[record.status]}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">No attendance taken yet.</p>
          )}
          {!months.length && attendance.length > 30 && <p className="muted">Showing the latest 30 of {attendance.length} classes.</p>}
        </Card>

        <Card
          title="Fees"
          aside={
            balance <= 0 && <ModalButton className="small-button" label="Record payment" title={`Payment from ${student.name}`}>
              {(close) => <PaymentForm students={[student]} amount={student.monthly_fee ?? undefined} today={today} onSave={(input) => done(api.addPayment(input), close)} />}
            </ModalButton>
          }
        >
          {dues.length > 0 && <DueList single dues={dues} byId={byId} today={today} onChange={onChange} />}
          {payments.length > 0 && (
            <>
              <h3>Received</h3>
              <PaymentList single payments={payments} byId={byId} today={today} onChange={onChange} />
            </>
          )}
          {!dues.length && !payments.length && <p className="muted">{student.fee_classes ? `The fee appears here after ${student.fee_classes} classes.` : 'No fees or payments yet.'}</p>}
          {!student.fee_classes && (
            <ModalButton className="button spaced" label="Add fee" title="Add monthly fee">
              {(close) => <DueForm student={student} today={today} onSave={(input) => done(api.addDue({ ...input, student_id: student.id }), close)} />}
            </ModalButton>
          )}
        </Card>

        <Card title="Notes">
          <NotesForm notes={student.notes} onSave={(notes) => done(api.updateStudent(student.id, { notes }))} />
        </Card>

        <Card
          title="Weekly classes"
          aside={
            <ModalButton className="small-button" label="Add class" title="Add weekly class">
              {(close) => <ScheduleForm onSave={(input) => done(api.addSchedule(student.id, input), close)} />}
            </ModalButton>
          }
        >
          {schedules.length ? (
            <ul className="records">
              {schedules.map((schedule) => {
                const name = `${WEEKDAYS[schedule.weekday]} at ${shortTime(schedule.starts_at)}`
                return (
                  <li key={schedule.id}>
                    <div>
                      <strong>{name}</strong>
                      <span>{schedule.minutes} minutes</span>
                    </div>
                    <RowActions name={name}>
                      <ModalButton className="small-button" label="Edit" ariaLabel={`Edit class: ${name}`} title="Edit weekly class">
                        {(close) => <ScheduleForm schedule={schedule} onSave={(input) => done(api.updateSchedule(schedule.id, input), close)} />}
                      </ModalButton>
                      <ConfirmButton
                        className="small-button"
                        label="Delete"
                        ariaLabel={`Delete class: ${name}`}
                        title="Delete weekly class"
                        message={`${name} will no longer be scheduled. Attendance already taken is kept.`}
                        onConfirm={() => done(api.removeSchedule(schedule.id))}
                      />
                    </RowActions>
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="muted">No weekly classes yet.</p>
          )}
        </Card>

        <Card title="Profile">
          {filled.length ? (
            <dl className="summary details">
              {filled.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="muted">No details yet. Use Edit to add contact information and a monthly fee.</p>
          )}
        </Card>
      </div>

      <Card title={student.active ? 'Archive or delete' : 'Restore or delete'}>
        <div className="actions">
          {student.active ? (
            <ConfirmButton
              label="Archive"
              title="Archive student"
              message={`${student.name} will leave the class list and will not be charged new monthly fees. All history is kept, and you can restore them later.`}
              onConfirm={() => done(api.updateStudent(student.id, { active: false }))}
            />
          ) : (
            <ConfirmButton
              label="Restore"
              title="Restore student"
              message={`${student.name} will be back on the class list, with fees as before.`}
              onConfirm={() => done(api.updateStudent(student.id, { active: true }))}
            />
          )}
          <ConfirmButton
            label="Delete"
            className="button danger"
            title="Delete student"
            message={`This permanently deletes ${student.name} with their schedule, attendance, fees and payments, including the income entries in Money. To keep the history, archive them instead.`}
            onConfirm={async () => {
              await api.removeStudent(student.id)
              await navigate('/tuition/students', { replace: true })
            }}
          />
        </div>
      </Card>
    </>
  )
}
