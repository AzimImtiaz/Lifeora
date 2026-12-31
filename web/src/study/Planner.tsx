import { CalendarDays, ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { useCallback, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Filters, usePhone } from '../components/Phone'
import { Calendar } from '../components/Calendar'
import { RemoteView } from '../components/RemoteView'
import { Segments } from '../components/Tabs'
import { Card, EmptyState } from '../components/ui'
import { formatDate, formatMinutes, isDateKey, localDay, localTime } from '../lib/format'
import { monthGrid, rangeOf, titleOf } from '../lib/period'
import { useRemote } from '../lib/useRemote'
import { useToday } from '../lib/useToday'
import type { Assignment, Exam, Plan } from './api'
import { AddPlanButton, PlanChip, PlanList } from './plan-ui'
import { PRIORITIES, planTitle } from './shared'
import { useStudy } from './StudyLayout'

const VIEWS = { day: 'Day', week: 'Week', month: 'Month', list: 'List' }
type View = keyof typeof VIEWS
const CHIPS = 3

function usePlans(from: string, to: string) {
  const { api } = useStudy()
  return useRemote(
    useCallback(async () => {
      const [plans, exams, assignments] = await Promise.all([api.plans(from, to), api.exams(), api.assignments()])
      return { plans, exams, assignments }
    }, [api, from, to]),
  )
}

export function Planner() {
  const { library } = useStudy()
  const { weekStartsOn } = library
  const today = useToday()
  const phone = usePhone()
  const [params, setParams] = useSearchParams()
  const [filters, setFilters] = useState({ search: '', subject: '', priority: '', status: '' })
  const asked = params.get('view') ?? ''
  const view = (Object.hasOwn(VIEWS, asked) ? asked : 'week') as View
  const dayParam = params.get('day')
  const day = isDateKey(dayParam) ? dayParam : today
  const period = view === 'list' ? 'month' : view
  const range = rangeOf(period, day, weekStartsOn)
  const { from, to } = view === 'month' ? monthGrid(day, weekStartsOn) : range
  const go = (next: { view?: View; day?: string }) => setParams({ view: next.view ?? view, day: next.day ?? day }, { replace: true })
  const linkTo = (target: string) => `/study/planner?view=day&day=${target}`

  const remote = usePlans(from, to)
  const matches = (plan: Plan) =>
    (!filters.subject || plan.subject_id === filters.subject) &&
    (!filters.priority || plan.priority === filters.priority) &&
    (!filters.status || plan.done === (filters.status === 'done')) &&
    `${planTitle(plan, library)} ${plan.notes}`.toLowerCase().includes(filters.search.trim().toLowerCase())
  const filtered = Object.values(filters).some(Boolean)
  const set = (name: keyof typeof filters) => (event: { target: { value: string } }) => setFilters({ ...filters, [name]: event.target.value })

  return (
    <div className="stack">
      <div className="toolbar">
        <Segments label="View" options={VIEWS} value={view} onChange={(next) => go({ view: next })} />
        <AddPlanButton
          className="button primary push"
          ariaLabel="Plan a session"
          label="Plan"
          day={view === 'day' ? day : today >= range.from && today <= range.to ? today : range.from} onChange={remote.reload} />
      </div>
      <div className="period-head">
        <button className="button" type="button" onClick={() => go({ day: rangeOf(period, day, weekStartsOn, -1).from })} aria-label={`Previous ${period}`}>
          <ChevronLeft aria-hidden="true" />
        </button>
        <h2 aria-live="polite">{titleOf(period, range)}</h2>
        <button className="button" type="button" onClick={() => go({ day: rangeOf(period, day, weekStartsOn, 1).from })} aria-label={`Next ${period}`}>
          <ChevronRight aria-hidden="true" />
        </button>
        {(today < range.from || today > range.to) && (
          <button className="button" type="button" onClick={() => go({ day: today })}>
            Today
          </button>
        )}
      </div>
      {/* On a phone the calendar comes first; its filters are in the list, and stay in sight while they are in use. */}
      {(!phone || view === 'list' || filtered) && <div className="toolbar">
        <Filters inUse={Object.values(filters)}>
          <label>
            Search
            <input type="search" value={filters.search} onChange={set('search')} placeholder="Title or notes" />
          </label>
          <label>
            Subject
            <select value={filters.subject} onChange={set('subject')}>
              <option value="">All</option>
              {library.subjects.map((subject) => (
                <option key={subject.id} value={subject.id}>
                  {subject.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Priority
            <select value={filters.priority} onChange={set('priority')}>
              <option value="">All</option>
              {Object.entries(PRIORITIES).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Status
            <select value={filters.status} onChange={set('status')}>
              <option value="">All</option>
              <option value="open">Not done</option>
              <option value="done">Done</option>
            </select>
          </label>
        </Filters>
      </div>}
      <RemoteView remote={remote}>
        {({ plans: all, exams, assignments }) => {
          const plans = all.filter(matches)
          const on = (target: string) => plans.filter((plan) => plan.planned_on === target)
          const deadlines = (target: string) => <Deadlines day={target} exams={exams} assignments={assignments} />
          if (view === 'day' || view === 'list') {
            const minutes = plans.reduce((total, plan) => total + plan.minutes, 0)
            return (
              <>
                {view === 'day' && deadlines(day)}
                {plans.length ? (
                  <Card title={view === 'day' ? 'Planned sessions' : 'All sessions this month'} aside={<span className="muted">{`${plans.length} · ${formatMinutes(minutes)}`}</span>}>
                    <PlanList plans={plans} dateOf={view === 'list' ? (plan) => formatDate(plan.planned_on, { weekday: 'short', day: 'numeric', month: 'short' }) : undefined} onChange={remote.reload} />
                  </Card>
                ) : (
                  <EmptyState icon={CalendarDays} title={filtered && all.length ? 'No matching sessions' : 'Nothing planned'}>
                    {filtered && all.length ? 'Change or clear the filters.' : 'Plan a session to see it here.'}
                  </EmptyState>
                )}
              </>
            )
          }
          return (
            <Calendar
              from={from}
              to={to}
              month={view === 'month' ? day : undefined}
              today={today}
              renderDay={(target) => {
                const items = on(target)
                const shown = view === 'month' ? items.slice(0, CHIPS) : items
                return (
                  <>
                    <div className="calendar-head">
                      <Link to={linkTo(target)} aria-label={`Open ${formatDate(target, { weekday: 'long', day: 'numeric', month: 'long' })}`}>
                        {formatDate(target, view === 'month' ? { day: 'numeric' } : { weekday: 'short', day: 'numeric' })}
                      </Link>
                      {view === 'week' && (
                        <AddPlanButton className="icon-button" day={target} label={<Plus aria-hidden="true" />} ariaLabel={`Plan a session on ${formatDate(target, { weekday: 'long', day: 'numeric', month: 'long' })}`} onChange={remote.reload} />
                      )}
                    </div>
                    {deadlines(target)}
                    {shown.map((plan) => (
                      <PlanChip key={plan.id} plan={plan} onChange={remote.reload} />
                    ))}
                    {items.length > shown.length && <Link className="more" to={linkTo(target)}>{`${items.length - shown.length} more`}</Link>}
                    {items.length > 0 && <Link className="count" to={linkTo(target)} aria-label={`${items.length} planned`}>{items.length}</Link>}
                  </>
                )
              }}
            />
          )
        }}
      </RemoteView>
    </div>
  )
}

function Deadlines({ day, exams, assignments }: { day: string; exams: Exam[]; assignments: Assignment[] }) {
  return (
    <>
      {exams
        .filter((exam) => localDay(exam.exam_at) === day)
        .map((exam) => (
          <Link key={exam.id} className="chip deadline" to="/study/exams">
            <time>{localTime(exam.exam_at)}</time>{' '}
            <span>{`Exam: ${exam.title}`}</span>
          </Link>
        ))}
      {assignments
        .filter((assignment) => assignment.due_at && localDay(assignment.due_at) === day && assignment.status !== 'done')
        .map((assignment) => (
          <Link key={assignment.id} className="chip deadline" to="/study/exams">
            <time>{localTime(assignment.due_at ?? '')}</time>{' '}
            <span>{`Due: ${assignment.title}`}</span>
          </Link>
        ))}
    </>
  )
}
