import type { SupabaseClient } from '@supabase/supabase-js'
import { Archive, Check } from 'lucide-react'
import { Fragment, lazy, Suspense, useCallback, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { backupDue, readReminder } from '../backup/reminder'
import { FoldCard, usePhone } from '../components/Phone'
import { Loading, RemoteView } from '../components/RemoteView'
import { Card, Failure, Figures, Meter, PageHeader, RecordList } from '../components/ui'
import { useClassicData } from '../data/useClassicData'
import { TargetMeter } from '../food/food-ui'
import { NUTRIENT_KEYS, TARGETS, TARGET_KEYS, count, formatValue } from '../food/shared'
import { formatTotals, sum } from '../lib/amounts'
import { PrayerCard } from '../islamic/PrayerCard'
import { addDays, formatDate, formatMinutes, formatMoney, formatNumber } from '../lib/format'
import { daysBetween, rangeOf } from '../lib/period'
import { useAction } from '../lib/useAction'
import { remember } from '../lib/saved'
import { useNow } from '../lib/useNow'
import { useRemote, type Remote } from '../lib/useRemote'
import { useToday } from '../lib/useToday'
import { BUDGET_PERIODS } from '../money/forms'
import { dueLabel } from '../money/shared'
import { isNative } from '../native'
import { useOrder, useSections, type SectionName } from '../sections'
import { countdown } from '../study/Exams'
import { streaks, totalOf } from '../study/shared'
import { announceTaskChange } from '../tasks/reminders'
import { dueText } from '../tasks/shared'
import { dueText as trackerDue, nextOn } from '../trackers/shared'
import { createDashboardApi, type DashboardApi, type Loaded, type Profile } from './api'
import { activityOf, agendaOf, shortDay, type Modules } from './shared'

const DailyBackup = lazy(() => import('../backup/DailyBackup'))

export function AccountDashboard({ client, userId }: { client: SupabaseClient; userId: string }) {
  const api = useMemo(() => createDashboardApi(client, userId), [client, userId])
  const today = useToday()
  const classic = useClassicData()
  const [remind] = useState(() => backupDue(readReminder(userId)))
  return (
    <>
      <PageHeader title="Dashboard" summary={formatDate(today, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} />
      {remind && (
        <div className="alerts">
          <p className="alert">
            <Archive aria-hidden="true" />
            <span>It is time for a new backup.</span>
            <Link to="/settings/backup">Back up now</Link>
          </p>
        </div>
      )}
      {isNative() && (
        <Suspense fallback={null}>
          <DailyBackup key={userId} client={client} userId={userId} />
        </Suspense>
      )}
      <Cards api={api} client={client} userId={userId} today={today} />
      {classic.status === 'ready' && (
        <p className="after-list">
          Entries from the classic app are kept separately. <Link to="/dashboard/classic">View them</Link>
        </p>
      )}
    </>
  )
}

/** What each card showed last. Only plans and lists stay on the device; money, tuition, health and food are kept while the app is open. */
const createMemory = (client: SupabaseClient, userId: string, today: string) => {
  const of = <T,>(name: string, device = false) => remember<T>(client, userId, name, { device })
  return {
    profile: of<Profile>('profile', true),
    tasks: of<Loaded<'tasks'>>('tasks', true),
    trackers: of<Loaded<'trackers'>>('trackers', true),
    // These are about one day, so yesterday's answer is no use.
    study: of<Loaded<'study'>>(`study ${today}`, true),
    money: of<Loaded<'money'>>(`money ${today}`),
    fitness: of<Loaded<'fitness'>>(`fitness ${today}`),
    food: of<Loaded<'food'>>(`food ${today}`),
    tuition: of<Loaded<'tuition'>>(`tuition ${today}`),
    bills: of<Loaded<'bills'>>(`bills ${today}`),
    days: of<Loaded<'days'>>(`days ${today}`),
  }
}

/** Every card starts at once. Those that need a setting wait for it, and nobody else does. */
function Cards({ api, client, userId, today }: { api: DashboardApi; client: SupabaseClient; userId: string; today: string }) {
  const known = useMemo(() => createMemory(client, userId, today), [client, userId, today])
  const shown = useSections()
  const { order } = useOrder()
  const [showFitness, showFood, showTrackers, showTuition] = [shown('fitness'), shown('food'), shown('trackers'), shown('tuition')]
  const profile = useRemote(
    useCallback(() => api.profile(), [api]),
    known.profile,
  )
  const weekStartsOn = profile.data?.week_starts_on
  const currency = profile.data?.currency
  const study = after(
    profile,
    useRemote(
      useCallback(() => (weekStartsOn === undefined ? NEVER : api.study(today, weekStartsOn)), [api, today, weekStartsOn]),
      known.study,
    ),
  )
  const money = after(
    profile,
    useRemote(
      useCallback(() => api.money(today), [api, today]),
      known.money,
    ),
  )
  const tasks = useRemote(
    useCallback(() => api.tasks(today), [api, today]),
    known.tasks,
  )
  const fitness = after(
    profile,
    useRemote(
      useCallback(() => (!showFitness || weekStartsOn === undefined ? NEVER : api.fitness(today, weekStartsOn)), [api, today, weekStartsOn, showFitness]),
      known.fitness,
    ),
  )
  const food = useRemote(
    useCallback(() => (showFood ? api.food(today) : NEVER), [api, today, showFood]),
    known.food,
  )
  const tuition = after(
    profile,
    useRemote(
      useCallback(() => (showTuition ? api.tuition(today) : NEVER), [api, today, showTuition]),
      known.tuition,
    ),
  )
  const bills = after(
    profile,
    useRemote(
      useCallback(() => api.bills(today), [api, today]),
      known.bills,
    ),
  )
  const trackers = useRemote(
    useCallback(() => (showTrackers ? api.trackers() : NEVER), [api, showTrackers]),
    known.trackers,
  )
  const first = addDays(today, -6)
  const days = useRemote(
    useCallback(() => api.days(first, today), [api, first, today]),
    known.days,
  )
  // A section that is off is not loaded, and nothing waits for it.
  const remotes = [study, money, tasks, ...(showFitness ? [fitness] : []), ...(showFood ? [food] : []), ...(showTuition ? [tuition] : []), bills, ...(showTrackers ? [trackers] : [])]
  const modules: Modules = {
    study: study.data,
    money: money.data,
    tasks: tasks.data,
    fitness: showFitness ? fitness.data : undefined,
    food: showFood ? food.data : undefined,
    tuition: showTuition ? tuition.data : undefined,
    bills: bills.data,
    trackers: showTrackers ? trackers.data : undefined,
  }
  // Lists that combine modules say so when a part is missing.
  const state = remotes.some((remote) => !remote.data && !remote.error) ? 'loading' : remotes.some((remote) => !remote.data) ? 'incomplete' : 'ready'
  const refreshing = [...remotes, days].some((remote) => remote.savedAt !== undefined && remote.pending)
  /** On a phone the first three are open, the same ones as in the bar below. */
  const isFolded = (name: SectionName) => order.indexOf(name) >= 3
  /** One card for each section, in the order chosen in the settings. Bills belong to money. */
  const cards: Partial<Record<SectionName, ReactNode>> = {
    tasks: (
      <Section title="Tasks" to="/tasks" remote={tasks} fold={isFolded('tasks')}>
        {(data) => (
          <TasksCard
            data={data}
            today={today}
            onDone={async (id) => {
              await api.finishTask(id, today)
              announceTaskChange()
              tasks.reload()
              days.reload()
            }}
          />
        )}
      </Section>
    ),
    study: (
      <Section title="Study" to="/study" remote={study} fold={isFolded('study')}>
        {(data) => <StudyCard data={data} today={today} weekStartsOn={data.library.weekStartsOn} />}
      </Section>
    ),
    money: (
      <>
        <Section title={`Money in ${formatDate(today, { month: 'long' })}`} to="/money" name="Money" remote={money} fold={isFolded('money')}>
          {(data) => <MoneyCard data={data} currency={currency} />}
        </Section>
        <Section title="Bills and debts" to="/money/recurring" name="Bills" remote={bills} fold>
          {(data) => <BillsCard data={data} today={today} currency={currency} />}
        </Section>
      </>
    ),
    fitness: (
      <Section title="Fitness" to="/fitness" remote={fitness} fold={isFolded('fitness')}>
        {(data) => <FitnessCard data={data} />}
      </Section>
    ),
    food: (
      <Section title="Food and water" to="/food" name="Food" remote={food} fold={isFolded('food')}>
        {(data) => <FoodCard data={data} />}
      </Section>
    ),
    tuition: (
      <Section title="Tuition" to="/tuition" remote={tuition} fold={isFolded('tuition')}>
        {(data) => <TuitionCard data={data} today={today} currency={currency} />}
      </Section>
    ),
    trackers: (
      <Section title="Trackers" to="/trackers" remote={trackers} fold={isFolded('trackers')}>
        {(data) => <TrackersCard data={data} today={today} />}
      </Section>
    ),
    // A section that is off is not in the order, so its card is never shown and asks nothing.
    islamic: <PrayerCard client={client} userId={userId} fold={isFolded('islamic')} />,
  }
  return (
    <>
      {refreshing && <div className="progress-line" role="status" aria-label="Checking for newer entries" />}
      <div className="dashboard">
        {state === 'ready' && !refreshing && isNew(modules) && <GettingStarted />}
        <QuickLinks tuition={Boolean(modules.tuition?.students.length)} />
        <Card title="Today" className="wide">
          <Agenda modules={modules} today={today} state={state} />
        </Card>
        {order.map((name) => (
          <Fragment key={name}>{cards[name]}</Fragment>
        ))}
        <FoldCard title="Recent activity" className="wide activity">
          <Activity modules={modules} state={state} />
        </FoldCard>
        <FoldCard title="Last 7 days" className="full">
          <RemoteView remote={days}>{(data) => <WeekTable data={data} days={daysBetween(first, today)} today={today} />}</RemoteView>
        </FoldCard>
      </div>
    </>
  )
}

/** Settings a card cannot do without. While they are missing the card is loading, or failed with them. */
const NEVER = new Promise<never>(() => undefined)
const after = <T,>(profile: Remote<Profile>, remote: Remote<T>): Remote<T> => {
  if (profile.data) return remote
  const reload = () => {
    profile.reload()
    remote.reload()
  }
  return { error: profile.error, pending: true, reload }
}

/** A card for one module, with its own loading and error state. */
function Section<T>({ title, to, name = title, remote, fold = false, children }: { title: string; to: string; name?: string; remote: Remote<T>; fold?: boolean; children: (data: T) => ReactNode }) {
  return (
    <FoldCard when={fold} title={title} aside={<Link to={to}>{`View ${name.toLowerCase()}`}</Link>}>
      <RemoteView remote={remote}>{children}</RemoteView>
    </FoldCard>
  )
}

/** Nothing anywhere yet, so the account was just made. */
const isNew = ({ study, money, tasks, fitness, food, tuition, bills, trackers }: Modules) =>
  ![study?.library.subjects, study?.latest, money?.latest, tasks?.due, tasks?.latest, fitness?.plans, fitness?.latest, food?.latest, tuition?.students, bills?.due, bills?.debts, trackers].some((list) => list?.length)

const FIRST_STEPS = [
  ['/account', 'Set your currency, time zone and first day of the week'],
  ['/planner', 'Set a goal for this week'],
  ['/study/subjects', 'Add a subject you study'],
  ['/money/transactions', 'Record an expense or income'],
  ['/tasks', 'Write down a task'],
  ['/trackers', 'Create a tracker for something of your own'],
  ['/settings/personalization', 'Choose your theme, font and colors'],
] as const
function GettingStarted() {
  const shown = useSections()
  return (
    <Card title="Getting started" className="full">
      <p className="muted">Your account is empty. Start with whatever you need; this list disappears with your first entry.</p>
      <ul className="records">
        {FIRST_STEPS.filter(([to]) => shown(to.slice(1))).map(([to, text]) => (
          <li key={to}>
            <Link to={to}>{text}</Link>
          </li>
        ))}
      </ul>
    </Card>
  )
}

type State = 'ready' | 'loading' | 'incomplete'
const Incomplete = () => <p className="muted spaced">Some modules could not be loaded, so this list may be incomplete.</p>

/** How many lines of today a phone shows at first. */
const AGENDA = 5

/** What is added most, one tap away on a phone. */
function QuickLinks({ tuition }: { tuition: boolean }) {
  if (!usePhone()) return null
  return (
    <nav className="quick-links" aria-label="Quick actions">
      {tuition && (
        <Link className="button" to="/tuition/attendance">
          Tick classes
        </Link>
      )}
      <Link className="button" to="/money?add=1">
        Add expense
      </Link>
      <Link className="button" to="/tasks?add=1">
        Add task
      </Link>
      <Link className="button" to="/study/timer">
        Study timer
      </Link>
    </nav>
  )
}

function Agenda({ modules, today, state }: { modules: Modules; today: string; state: State }) {
  const phone = usePhone()
  const [all, setAll] = useState(false)
  const items = agendaOf(modules, today)
  const short = phone && !all && items.length > AGENDA + 1
  if (state === 'loading' && !items.length) return <Loading />
  return (
    <>
      {items.length > 0 && (
        <ul className="records">
          {(short ? items.slice(0, AGENDA) : items).map(({ id, icon: Icon, title, detail, to, time, done }) => (
            <li key={id}>
              <Icon aria-hidden="true" />
              <div>
                <strong>
                  <Link className="plain-link" to={to}>
                    {title}
                  </Link>
                </strong>
                <span>{detail}</span>
              </div>
              {done && (
                <span className="eaten">
                  <Check aria-hidden="true" />
                  Done
                </span>
              )}
              {time && <time>{time}</time>}
            </li>
          ))}
        </ul>
      )}
      {short && (
        <button className="button spaced" type="button" onClick={() => setAll(true)}>
          {`Show all ${items.length}`}
        </button>
      )}
      {state === 'loading' && (
        <p className="muted spaced" role="status">
          Still loading the other modules
        </p>
      )}
      {!items.length && state === 'ready' && <p className="muted">Nothing is planned or due today.</p>}
      {state === 'incomplete' && <Incomplete />}
    </>
  )
}

function Activity({ modules, state }: { modules: Modules; state: State }) {
  const records = activityOf(modules)
  if (state === 'loading') return <Loading />
  return (
    <>
      {records.length > 0 && <RecordList records={records} icons />}
      {!records.length && state === 'ready' && <p className="muted">No activity yet.</p>}
      {state === 'incomplete' && <Incomplete />}
    </>
  )
}

function TasksCard({ data, today, onDone }: { data: Loaded<'tasks'>; today: string; onDone: (id: string) => Promise<void> }) {
  const { busy, failure, run } = useAction()
  const { due } = data
  const late = due.filter((task) => (task.due_on ?? '') < today).length
  return (
    <>
      <Figures
        figures={[
          ['Overdue', late],
          ['Due today', due.filter((task) => task.due_on === today).length],
        ]}
      />
      <Failure>{failure}</Failure>
      {due.length ? (
        <ul className="records spaced">
          {due.slice(0, 5).map((task) => (
            <li key={task.id}>
              <button className="check" type="button" disabled={busy} aria-label={`Complete ${task.title}`} onClick={() => run(() => onDone(task.id))}>
                <Check aria-hidden="true" />
              </button>
              <div>
                <strong>
                  <Link className="plain-link" to={`/tasks/item/${task.id}`}>
                    {task.title}
                  </Link>
                </strong>
                <span className={(task.due_on ?? '') < today ? 'status-text late' : undefined}>{dueText({ ...task, start_on: null, completed_on: null }, today)}</span>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted spaced">Nothing is due in the next 7 days.</p>
      )}
      {due.length > 5 && <p className="muted">{`${due.length - 5} more due within 7 days.`}</p>}
    </>
  )
}

function StudyCard({ data, today, weekStartsOn }: { data: Loaded<'study'>; today: string; weekStartsOn: number }) {
  const now = useNow(false)
  const { totals, exams, assignments, since } = data
  const week = rangeOf('week', today, weekStartsOn)
  const ofToday = totals.filter((row) => row.day === today)
  const studied = totalOf(ofToday, 'studied')
  const planned = totalOf(ofToday, 'planned')
  const { current } = streaks(daysBetween(since, today), new Set(totals.filter((row) => row.studied > 0 && row.day <= today).map((row) => row.day)))
  const exam = exams.find((item) => Date.parse(item.exam_at) >= now)
  const open = assignments.filter((item) => item.status !== 'done' && item.due_at)
  const late = open.filter((item) => Date.parse(item.due_at ?? '') < now).length
  return (
    <>
      <Figures
        figures={[
          ['Today', formatMinutes(studied)],
          [
            'This week',
            formatMinutes(
              totalOf(
                totals.filter((row) => row.day >= week.from && row.day <= week.to),
                'studied',
              ),
            ),
          ],
          ['Current streak', count(current, 'day')],
          ['Assignments due', late ? `${open.length}, ${late} overdue` : open.length],
        ]}
      />
      {planned > 0 && (
        <Spaced>
          <Meter label="Today's plan" value={`${formatMinutes(studied)} of ${formatMinutes(planned)}`} percent={Math.min(100, Math.round((studied / planned) * 100))} />
        </Spaced>
      )}
      <p className="muted spaced">{exam ? `Next exam: ${exam.title}, ${countdown(exam.exam_at, today, now).replace(/^[IT]/, (letter) => letter.toLowerCase())}` : 'No upcoming exams.'}</p>
    </>
  )
}

const Spaced = ({ children }: { children: ReactNode }) => <div className="spaced">{children}</div>

function MoneyCard({ data, currency }: { data: Loaded<'money'>; currency?: string }) {
  // Amounts in different currencies are never added together.
  const of = (type: 'income' | 'expense') => data.totals.filter((row) => row.type === type).map((row) => ({ currency: row.currency, amount: row.total }))
  const income = of('income')
  const expenses = of('expense')
  const budgets = [...data.budgets].sort((a, b) => b.spent / b.amount - a.spent / a.amount).slice(0, 2)
  return (
    <>
      <Figures
        figures={[
          ['Income', formatTotals(income, currency)],
          ['Expenses', formatTotals(expenses, currency)],
          ['Balance', formatTotals([...income, ...expenses.map((row) => ({ ...row, amount: -row.amount }))], currency)],
        ]}
      />
      <Spaced>
        {budgets.map((budget) => {
          const left = sum([budget.amount, -budget.spent])
          return (
            <Meter
              key={budget.id}
              label={`${budget.category_name ?? 'All spending'}, ${BUDGET_PERIODS[budget.period].toLowerCase()}`}
              value={left < 0 ? `Over by ${formatMoney(-left, budget.currency)}` : `${formatMoney(left, budget.currency)} left`}
              percent={Math.min(100, Math.round((budget.spent / budget.amount) * 100))}
              over={left < 0}
            />
          )
        })}
        {!budgets.length && (
          <p className="muted">
            <Link to="/money/budgets">Set a budget</Link> to follow it here.
          </p>
        )}
      </Spaced>
    </>
  )
}

function FitnessCard({ data }: { data: Loaded<'fitness'> }) {
  const { week, weight, weeklyTarget, latest } = data
  return (
    <>
      <Figures
        figures={[
          ['This week', count(week.length, 'workout')],
          ['Time', formatMinutes(week.reduce((total, workout) => total + (workout.minutes ?? 0), 0))],
          ['Body weight', weight === null ? 'Not recorded' : `${formatNumber(weight)} kg`],
        ]}
      />
      {weeklyTarget !== null && (
        <Spaced>
          <Meter label="Weekly goal" value={`${week.length} of ${count(weeklyTarget, 'workout')}`} percent={Math.min(100, Math.floor((week.length / weeklyTarget) * 100))} />
        </Spaced>
      )}
      <p className="spaced">{latest[0] ? <span className="muted">{`Last workout: ${latest[0].name}, ${formatDate(latest[0].performed_on)}`}</span> : <Link to="/fitness/log">Log your first workout</Link>}</p>
    </>
  )
}

function FoodCard({ data }: { data: Loaded<'food'> }) {
  const { today: totals, targets } = data
  const set = TARGET_KEYS.flatMap((key) => (targets[key] ? [[key, targets[key]] as const] : []))
  const eaten = data.planned.filter((row) => row.eaten_id).length
  return (
    <>
      {set.map(([key, target]) => (
        <TargetMeter key={key} name={key} value={totals?.[key] ?? null} target={target} />
      ))}
      {!set.length && (
        <>
          <Figures figures={[...NUTRIENT_KEYS.slice(0, 2), 'water_ml' as const].map((key) => [TARGETS[key].label, formatValue(key, totals?.[key] ?? null)])} />
          <p className="muted spaced">
            <Link to="/food/goals">Set daily targets</Link> to see your progress.
          </p>
        </>
      )}
      {totals && totals.unknown > 0 && <p className="muted spaced">{`${count(totals.unknown, 'entry has', 'entries have')} no calories, so the total may be too low.`}</p>}
      {data.planned.length > 0 && <p className="muted spaced">{`${eaten} of ${count(data.planned.length, 'planned meal')} eaten.`}</p>}
    </>
  )
}

function TuitionCard({ data, today, currency }: { data: Loaded<'tuition'>; today: string; currency?: string }) {
  const { students, unpaid, payments } = data
  if (!students.length) {
    return (
      <p className="muted">
        <Link to="/tuition/students">Add your first student</Link> to plan classes and track fees.
      </p>
    )
  }
  const currencyOf = (id: string) => students.find((student) => student.id === id)?.currency ?? currency ?? ''
  const fallback = students[0]?.currency
  return (
    <Figures
      figures={[
        [
          'Paid this month',
          formatTotals(
            payments.map((row) => ({ currency: currencyOf(row.student_id), amount: row.amount })),
            fallback,
          ),
        ],
        [
          'Unpaid, all months',
          formatTotals(
            unpaid.map((row) => ({ currency: currencyOf(row.student_id), amount: row.outstanding })),
            fallback,
          ),
        ],
        ['Overdue fees', unpaid.filter((row) => row.due_on && row.due_on < today).length],
        ['Active students', students.filter((student) => student.active).length],
      ]}
    />
  )
}

function BillsCard({ data, today, currency }: { data: Loaded<'bills'>; today: string; currency?: string }) {
  const owed = (direction: 'i_owe' | 'owed_to_me') =>
    formatTotals(
      data.debts.filter((debt) => debt.direction === direction).map((debt) => ({ currency: debt.currency, amount: debt.left })),
      currency,
    )
  return (
    <>
      {data.debts.length > 0 && (
        <Figures
          figures={[
            ['I owe', owed('i_owe')],
            ['Owed to me', owed('owed_to_me')],
          ]}
        />
      )}
      {data.due.length ? (
        <ul className="records spaced">
          {data.due.slice(0, 4).map((item) => (
            <li key={item.id}>
              <div>
                <strong>{item.name}</strong>
                <span className={item.next_due_on < today ? 'status-text late' : undefined}>{`${formatMoney(item.amount, item.currency)}, ${dueLabel(item.next_due_on, today).replace(/^./, (letter) => letter.toLowerCase())}`}</span>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted spaced">No payments are due in the next 7 days.</p>
      )}
      {data.due.length > 4 && <p className="muted">{`${data.due.length - 4} more due within 7 days.`}</p>}
    </>
  )
}

function TrackersCard({ data, today }: { data: Loaded<'trackers'>; today: string }) {
  if (!data.length)
    return (
      <p className="muted">
        <Link to="/trackers">Create a tracker</Link> for anything you want to follow.
      </p>
    )
  return (
    <ul className="records">
      {[...data]
        .sort((a, b) => nextOn(a, today).localeCompare(nextOn(b, today)))
        .slice(0, 4)
        .map((tracker) => {
          const due = trackerDue(tracker, today)
          return (
            <li key={tracker.id}>
              <div>
                <strong>
                  <Link className="plain-link" to={`/trackers/${tracker.id}`}>
                    {tracker.name}
                  </Link>
                </strong>
                <span className={due.late ? 'status-text late' : undefined}>{due.text}</span>
              </div>
            </li>
          )
        })}
    </ul>
  )
}

type WeekRow = [name: string, value: (day: string) => string | number]
function WeekTable({ data, days, today }: { data: Loaded<'days'>; days: string[]; today: string }) {
  const shown = useSections()
  const metric = (name: string) => (day: string) => data.metrics.find((row) => row.day === day && row.metric === name)?.amount ?? 0
  const nutrition = (key: 'calories' | 'water_ml') => (day: string) => {
    const value = data.nutrition.find((row) => row.day === day)?.[key] ?? null
    return value === null ? 'None' : formatValue(key, value)
  }
  const study = metric('study_minutes')
  const rows: WeekRow[] = [
    ['Study time', (day) => formatMinutes(study(day))],
    ['Tasks completed', metric('tasks_done')],
    ...(shown('fitness') ? ([['Workouts', metric('workouts')]] as WeekRow[]) : []),
    ...(shown('food')
      ? ([
          ['Calories', nutrition('calories')],
          ['Water', nutrition('water_ml')],
        ] as WeekRow[])
      : []),
  ]
  return (
    <div className="table-scroll">
      <table className="data-table">
        <thead>
          <tr>
            <th scope="col">Activity</th>
            {days.map((day) => (
              <th key={day} scope="col" className="number">
                {day === today ? 'Today' : shortDay(day)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, value]) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              {days.map((day) => (
                <td key={day} className="number">
                  {value(day)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
