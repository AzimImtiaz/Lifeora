import { CircleAlert, NotebookPen } from 'lucide-react'
import { Link, Navigate } from 'react-router'
import { useAuth } from '../auth/context'
import { AccountDashboard } from '../dashboard/AccountDashboard'
import { Card, ClassicLink, EmptyState, Meter, PageHeader, RecordList } from '../components/ui'
import { Loading } from '../components/RemoteView'
import { WeekChart } from '../components/WeekChart'
import { dayScore, monthTotals, nutritionScore, openTasks, percent, type ClassicData } from '../data/classic'
import { useClassicData } from '../data/useClassicData'
import { addDays, formatDate, formatMoney, formatNumber } from '../lib/format'
import { useToday } from '../lib/useToday'
import { MODULES } from '../modules'
import { isNative } from '../native'

/** All modules of the account. Without one, the entries of the classic app. */
export function Dashboard() {
  const auth = useAuth()
  if (auth.status === 'signedIn') return <AccountDashboard key={auth.user.id} client={auth.client} userId={auth.user.id} />
  if (auth.status === 'loading') return <Loading />
  if (isNative() && auth.status === 'signedOut') return <Navigate to="/login" replace state={{ from: '/' }} />
  return (
    <>
      <ClassicDashboard />
      {auth.status === 'signedOut' && (
        <p className="after-list">
          <Link to="/login" state={{ from: '/' }}>
            Sign in
          </Link>{' '}
          to see all your modules here.
        </p>
      )}
    </>
  )
}

export function ClassicDashboard() {
  const result = useClassicData()
  const today = useToday()
  return (
    <>
      <PageHeader
        title="Dashboard"
        summary={formatDate(today, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
        action={<ClassicLink primary>Add in classic app</ClassicLink>}
      />
      {result.status === 'ready' && <Overview data={result.data} today={today} />}
      {result.status === 'empty' && (
        <EmptyState icon={NotebookPen} title="Nothing recorded yet">
          Add a study session, expense or task in the classic app and it appears here.
        </EmptyState>
      )}
      {result.status === 'unreadable' && (
        <EmptyState icon={CircleAlert} title="Saved data could not be read">
          Open the classic app to download the original data or import a backup.
        </EmptyState>
      )}
    </>
  )
}

function Overview({ data, today }: { data: ClassicData; today: string }) {
  const { goals } = data
  const byDate = new Map(data.days.map((day) => [day.date, day]))
  const day = byDate.get(today)
  const week = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(today, i - 6)
    const entry = byDate.get(date)
    return { date, score: entry ? dayScore(entry, goals) : null }
  })
  const month = monthTotals(data, today.slice(0, 7))
  const overBudget = month.spent > data.monthlyBudget
  const tasks = openTasks(data)
  const activity = MODULES.filter((module) => module.id !== 'tasks')
    .flatMap((module) => 
      module
        .records(data)
        .filter((record) => record.date <= today)
        .slice(0, 6)
        .map((record) => ({ ...record, icon: module.icon })),
    )
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 6)

  return (
    <div className="dashboard">
      <Card title="Today" className="wide">
        <div className="today">
          <div className="score">
            <span className="score-value">{day ? dayScore(day, goals) : 0}%</span>
            <span className="muted">of today's targets</span>
          </div>
          <div className="meters">
            <Meter label="Study" value={`${formatNumber(day?.studyHours ?? 0)} of ${formatNumber(goals.study)} h`} percent={percent(day?.studyHours ?? 0, goals.study)} />
            <Meter label="Nutrition" value={`${day ? nutritionScore(day, goals) : 0}%`} percent={day ? nutritionScore(day, goals) : 0} />
            <Meter label="Workout" value={day?.gymDone ? 'Completed' : 'Not logged'} percent={day?.gymDone ? 100 : 0} />
          </div>
        </div>
      </Card>

      <Card title="Daily score, last 7 days">
        <WeekChart days={week} />
      </Card>

      <Card title="Upcoming tasks" aside={<Link to="/tasks">{tasks.length ? `All ${tasks.length} open` : 'View tasks'}</Link>}>
        {tasks.length ? (
          <ul className="records">
            {tasks.slice(0, 5).map((task) => (
              <li key={task.id}>
                <div>
                  <strong>{task.title}</strong>
                  <span>{task.priority} priority</span>
                </div>
                {task.due && (
                  <span className={task.due < today ? 'due late' : 'due'}>
                    {task.due < today ? 'Overdue, ' : ''}
                    {task.due === today ? 'Today' : formatDate(task.due, { day: 'numeric', month: 'short' })}
                  </span>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">No open tasks.</p>
        )}
      </Card>

      <Card title={`Money in ${formatDate(today, { month: 'long' })}`} className="wide" aside={<Link to="/money">View money</Link>}>
        <dl className="figures">
          <div>
            <dt>Income</dt>
            <dd>{formatMoney(month.income)}</dd>
          </div>
          <div>
            <dt>Spent</dt>
            <dd>{formatMoney(month.spent)}</dd>
          </div>
          <div>
            <dt>Net</dt>
            <dd>{formatMoney(month.net)}</dd>
          </div>
        </dl>
        <Meter
          label="Monthly budget"
          value={overBudget ? `Over by ${formatMoney(month.spent - data.monthlyBudget)}` : `${formatMoney(data.monthlyBudget - month.spent)} left`}
          percent={data.monthlyBudget ? percent(month.spent, data.monthlyBudget) : month.spent ? 100 : 0}
          over={overBudget}
        />
      </Card>

      <Card title="Recent activity" className="full">
        {activity.length ? <RecordList records={activity} icons /> : <p className="muted">No activity yet.</p>}
      </Card>
    </div>
  )
}
