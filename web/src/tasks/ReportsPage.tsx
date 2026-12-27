import { Download } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { PairChart } from '../components/BarChart'
import { PeriodNav } from '../components/PeriodNav'
import { Segments } from '../components/Tabs'
import { Card } from '../components/ui'
import { downloadFile, toCsv } from '../lib/csv'
import { formatDate, localDay } from '../lib/format'
import { bucketsOf, rangeOf } from '../lib/period'
import { useToday } from '../lib/useToday'
import { projectDue } from './Projects'
import { PRIORITIES, PROJECT_STATUSES, isOverdue, progressOf } from './shared'
import { useTasks } from './TasksLayout'

const PERIODS = { week: 'Week', month: 'Month', year: 'Year' }

export function ReportsPage() {
  const { data } = useTasks()
  const { tasks, projects, milestones, weekStartsOn } = data
  const today = useToday()
  const [period, setPeriod] = useState<keyof typeof PERIODS>('week')
  const [day, setDay] = useState(today)
  const range = rangeOf(period, day, weekStartsOn)
  const before = rangeOf(period, day, weekStartsOn, -1)
  const within = (date: string | null, { from, to }: typeof range) => date !== null && date >= from && date <= to
  const completed = tasks.filter((task) => within(task.completed_on, range))
  const earlier = tasks.filter((task) => within(task.completed_on, before)).length
  const added = tasks.filter((task) => within(localDay(task.created_at), range))
  const dated = completed.filter((task) => task.due_on)
  const onTime = dated.filter((task) => (task.completed_on ?? '') <= (task.due_on ?? '')).length
  const open = tasks.filter((task) => task.status !== 'done')
  const inBucket = (date: string | null, key: string) => date !== null && (period === 'year' ? date.slice(0, 7) === key.slice(0, 7) : date === key)
  const buckets = bucketsOf(period, range).map((bucket) => ({
    ...bucket,
    added: added.filter((task) => inBucket(localDay(task.created_at), bucket.key)).length,
    completed: completed.filter((task) => inBucket(task.completed_on, bucket.key)).length,
  }))
  const figures: [string, string | number][] = [
    ['Completed', completed.length],
    [`Previous ${period}`, earlier],
    ['Added', added.length],
    ['Completed on time', dated.length ? `${Math.round((onTime / dated.length) * 100)}%` : 'No due dates'],
  ]
  const now: [string, number][] = [
    ['Pending', open.length],
    ['In progress', open.filter((task) => task.status === 'in_progress').length],
    ['Overdue', open.filter((task) => isOverdue(task, today)).length],
    ['Completed in total', tasks.length - open.length],
  ]
  const report = projects.map((project) => {
    const own = tasks.filter((task) => task.project_id === project.id)
    const steps = milestones.filter((item) => item.project_id === project.id)
    return { project, ...progressOf(own), overdue: own.filter((task) => isOverdue(task, today)).length, reached: steps.filter((item) => item.done).length, steps: steps.length }
  })
  const exportCsv = () =>
    downloadFile(
      `syntra-projects-${today}.csv`,
      toCsv([
        ['Project', 'Status', 'Deadline', 'Tasks', 'Completed', 'Progress %', 'Overdue', 'Milestones', 'Milestones reached'],
        ...report.map((row) => [row.project.name, PROJECT_STATUSES[row.project.status], row.project.due_on ?? '', row.total, row.done, row.percent, row.overdue, row.steps, row.reached]),
      ]),
      'text/csv',
    )

  return (
    <div className="stack">
      <Card title="Right now">
        <Figures figures={now} />
      </Card>
      <div className="toolbar">
        <Segments label="Period" options={PERIODS} value={period} onChange={setPeriod} />
      </div>
      <PeriodNav period={period} day={day} weekStartsOn={weekStartsOn} onChange={setDay} />
      <Card title="Productivity">
        <Figures figures={figures} />
      </Card>
      {added.length + completed.length > 0 ? (
        <div className="columns">
          <Card title="Added and completed tasks">
            <div className={period === 'month' ? 'dense-chart' : undefined}>
              <PairChart
                names={['Added', 'Completed']}
                max={Math.max(...buckets.flatMap((bucket) => [bucket.added, bucket.completed]))}
                pairs={buckets.map((bucket) => ({ key: bucket.key, label: bucket.label, first: { value: bucket.added, text: String(bucket.added) }, second: { value: bucket.completed, text: String(bucket.completed) } }))}
              />
            </div>
            <div className="sr-only">
              <table>
                <caption>Added and completed tasks</caption>
                <thead>
                  <tr>
                    <th scope="col">{period === 'year' ? 'Month' : 'Day'}</th>
                    <th scope="col">Added</th>
                    <th scope="col">Completed</th>
                  </tr>
                </thead>
                <tbody>
                  {buckets.map((bucket) => (
                    <tr key={bucket.key}>
                      <th scope="row">{formatDate(bucket.key, period === 'year' ? { month: 'long' } : undefined)}</th>
                      <td>{bucket.added}</td>
                      <td>{bucket.completed}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          <Card title="Completed by priority">
            <Figures figures={Object.entries(PRIORITIES).map(([priority, label]) => [label, completed.filter((task) => task.priority === priority).length])} />
          </Card>
        </div>
      ) : (
        <p className="muted">No tasks were added or completed in this {period}.</p>
      )}
      <Card
        title="Projects"
        aside={
          <button className="small-button" type="button" disabled={!report.length} onClick={exportCsv}>
            <Download aria-hidden="true" />
            Export CSV
          </button>
        }
      >
        {report.length ? (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Project</th>
                  <th scope="col">Status</th>
                  <th scope="col">Deadline</th>
                  <th scope="col" className="number">
                    Tasks
                  </th>
                  <th scope="col" className="number">
                    Progress
                  </th>
                  <th scope="col" className="number">
                    Milestones
                  </th>
                </tr>
              </thead>
              <tbody>
                {report.map((row) => (
                  <tr key={row.project.id}>
                    <th scope="row">
                      <Link to={`/tasks/projects/${row.project.id}`}>{row.project.name}</Link>
                    </th>
                    <td>{PROJECT_STATUSES[row.project.status]}</td>
                    <td>{projectDue(row.project, today).text}</td>
                    <td className="number">{`${row.done} of ${row.total}`}</td>
                    <td className="number">{`${row.percent}%`}</td>
                    <td className="number">{`${row.reached} of ${row.steps}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted">No projects yet.</p>
        )}
      </Card>
    </div>
  )
}

function Figures({ figures }: { figures: [string, string | number][] }) {
  return (
    <dl className="summary compact">
      {figures.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  )
}
