import { CalendarDays, Plus } from 'lucide-react'
import { Link, useSearchParams } from 'react-router'
import { Calendar } from '../components/Calendar'
import { PeriodNav } from '../components/PeriodNav'
import { Segments } from '../components/Tabs'
import { Card, EmptyState } from '../components/ui'
import { formatDate, isDateKey } from '../lib/format'
import { monthGrid, rangeOf } from '../lib/period'
import { useToday } from '../lib/useToday'
import { PRIORITIES, STATUSES, matches, sortTasks } from './shared'
import { AddTaskButton, FilterBar, TaskList, taskPath } from './task-ui'
import { useTasks } from './TasksLayout'

const VIEWS = { day: 'Day', week: 'Week', month: 'Month' }
type View = keyof typeof VIEWS
const CHIPS = 3
const FULL = { weekday: 'long', day: 'numeric', month: 'long' } as const

/** Tasks on their due date, with project deadlines and milestones. */
export function CalendarPage() {
  const { data, filters } = useTasks()
  const { weekStartsOn } = data
  const today = useToday()
  const [params, setParams] = useSearchParams()
  const asked = params.get('view') ?? ''
  const view = (Object.hasOwn(VIEWS, asked) ? asked : 'month') as View
  const dayParam = params.get('day')
  const day = isDateKey(dayParam) ? dayParam : today
  const { from, to } = view === 'month' ? monthGrid(day, weekStartsOn) : rangeOf(view, day, weekStartsOn)
  const go = (next: { view?: View; day?: string }) => setParams({ view: next.view ?? view, day: next.day ?? day }, { replace: true })
  const linkTo = (target: string) => `/tasks/calendar?view=day&day=${target}`
  const found = data.tasks.filter((task) => matches(task, filters, data.projects))
  const undated = found.filter((task) => task.status !== 'done' && !task.due_on).length
  const on = (target: string) =>
    sortTasks(
      found.filter((task) => task.due_on === target),
      'priority',
    )
  const deadlines = (target: string) => {
    const projects = data.projects.filter((project) => ['active', 'paused'].includes(project.status) && (!filters.project || project.id === filters.project))
    return [
      ...projects.filter((project) => project.due_on === target).map((project) => ({ id: project.id, project: project.id, text: `Deadline: ${project.name}` })),
      ...data.milestones
        .filter((item) => item.due_on === target && !item.done && projects.some((project) => project.id === item.project_id))
        .map((item) => ({ id: item.id, project: item.project_id, text: `Milestone: ${item.title}` })),
    ].map((item) => (
      <Link key={item.id} className="chip deadline" to={`/tasks/projects/${item.project}`}>
        {item.text}
      </Link>
    ))
  }
  return (
    <div className="stack">
      <div className="toolbar">
        <Segments label="View" options={VIEWS} value={view} onChange={(next) => go({ view: next })} />
        <div className="push">
          <AddTaskButton preset={{ due_on: view === 'day' ? day : null }} />
        </div>
      </div>
      <PeriodNav period={view} day={day} weekStartsOn={weekStartsOn} onChange={(next) => go({ day: next })} />
      <FilterBar />
      {view === 'day' ? (
        <>
          {deadlines(day)}
          {on(day).length ? (
            <Card title="Due this day">
              <TaskList tasks={on(day)} />
            </Card>
          ) : (
            <EmptyState icon={CalendarDays} title="No tasks due">
              Tasks appear on their due date.
            </EmptyState>
          )}
        </>
      ) : (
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
                  <Link to={linkTo(target)} aria-label={`Open ${formatDate(target, FULL)}`}>
                    {formatDate(target, view === 'month' ? { day: 'numeric' } : { weekday: 'short', day: 'numeric' })}
                  </Link>
                  {view === 'week' && <AddTaskButton className="icon-button" preset={{ due_on: target }} label={<Plus aria-hidden="true" />} ariaLabel={`Add task due on ${formatDate(target, FULL)}`} />}
                </div>
                {deadlines(target)}
                {shown.map((task) => (
                  <Link
                    key={task.id}
                    className={`chip ${task.priority}${task.status === 'done' ? ' done' : ''}`}
                    to={taskPath(task.id)}
                    aria-label={`${task.title}, ${PRIORITIES[task.priority].toLowerCase()} priority, ${STATUSES[task.status].toLowerCase()}`}
                  >
                    {task.title}
                  </Link>
                ))}
                {items.length > shown.length && <Link className="more" to={linkTo(target)}>{`${items.length - shown.length} more`}</Link>}
                {items.length > 0 && (
                  <Link className="count" to={linkTo(target)} aria-label={`${items.length} ${items.length === 1 ? 'task' : 'tasks'} due`}>
                    {items.length}
                  </Link>
                )}
              </>
            )
          }}
        />
      )}
      {undated > 0 && <p className="muted">{`${undated} open ${undated === 1 ? 'task has' : 'tasks have'} no due date and ${undated === 1 ? 'is' : 'are'} not shown here.`}</p>}
    </div>
  )
}
