import { GraduationCap, Plus } from 'lucide-react'
import { useCallback, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { ModalButton } from '../components/Modal'
import { RemoteView } from '../components/RemoteView'
import { Card, EmptyState } from '../components/ui'
import { formatMoney } from '../lib/format'
import { useRemote } from '../lib/useRemote'
import { useToday } from '../lib/useToday'
import { StudentForm } from './forms'
import { feeText } from './shared'
import { useTuition } from './TuitionLayout'

export function Students() {
  const api = useTuition()
  const navigate = useNavigate()
  const today = useToday()
  const [search, setSearch] = useState('')
  const [show, setShow] = useState('active')
  const remote = useRemote(
    useCallback(async () => {
      const [students, balances, counts, currency] = await Promise.all([api.students(), api.balances(), api.classCounts(), api.defaultCurrency()])
      return { students, currency, counts: new Map(counts.map((count) => [count.student_id, count])), balances: new Map(balances.map((b) => [b.student_id, b.outstanding])) }
    }, [api]),
  )
  return (
    <RemoteView remote={remote}>
      {({ students, balances, counts, currency }) => {
        const term = search.trim().toLowerCase()
        const found = students.filter(
          (s) => (show === 'all' || s.active === (show === 'active')) && [s.name, s.subject, s.phone, s.guardian_name, s.guardian_phone].some((text) => text?.toLowerCase().includes(term) ?? false),
        )
        return (
          <div className="stack">
            <div className="toolbar">
              {/* A short list needs no filter. */}
              {(students.length > 6 || students.some((student) => !student.active)) && (
                <>
                  <label>
                    Search
                    <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name, subject or phone" />
                  </label>
                  <label>
                    Show
                    <select value={show} onChange={(event) => setShow(event.target.value)}>
                      <option value="active">Active</option>
                      <option value="archived">Archived</option>
                      <option value="all">All</option>
                    </select>
                  </label>
                </>
              )}
              <ModalButton
                className="button primary push"
                title="Add student"
                label={
                  <>
                    <Plus aria-hidden="true" />
                    Add student
                  </>
                }
              >
                {() => <StudentForm currency={currency} today={today} onSave={async (input) => void navigate(`/tuition/students/${await api.addStudent(input)}`)} />}
              </ModalButton>
            </div>
            {found.length ? (
              <Card title="Students" aside={<span className="muted">{found.length}</span>}>
                <ul className="records">
                  {found.map((student) => {
                    const owed = balances.get(student.id) ?? 0
                    const count = counts.get(student.id)
                    return (
                      <li key={student.id} className="tap">
                        <div>
                          <Link to={`/tuition/students/${student.id}`}>
                            <strong>{student.name}</strong>
                          </Link>
                          <span>
                            {[student.subject, count && `${count.taken} / ${count.classes} classes`, feeText(student), !student.active && 'Archived'].filter(Boolean).join(' · ') || 'No details yet'}
                          </span>
                          {count && (
                            <div className="track" aria-hidden="true">
                              <div className="fill" style={{ width: `${(count.taken / count.classes) * 100}%` }} />
                            </div>
                          )}
                        </div>
                        <span className={owed > 0 ? 'amount' : 'status-text'}>
                          {owed > 0 ? `${formatMoney(owed, student.currency)} unpaid` : owed < 0 ? `${formatMoney(-owed, student.currency)} in advance` : 'Nothing unpaid'}
                        </span>
                      </li>
                    )
                  })}
                </ul>
              </Card>
            ) : (
              <EmptyState icon={GraduationCap} title={students.length ? 'No matching students' : 'No students yet'}>
                {students.length ? 'Try another search, or show archived students.' : 'Add a student to plan classes, take attendance and track fees.'}
              </EmptyState>
            )}
          </div>
        )
      }}
    </RemoteView>
  )
}
