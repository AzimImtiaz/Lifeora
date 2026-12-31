import { useCallback } from 'react'
import { Link } from 'react-router'
import { BarChart } from '../components/BarChart'
import { RemoteView } from '../components/RemoteView'
import { FoldCard } from '../components/Phone'
import { Card, EmptyState, Figures, Meter } from '../components/ui'
import { BookOpen, Play } from 'lucide-react'
import { addDays, formatDate, formatMinutes } from '../lib/format'
import { bucketsOf, daysBetween, rangeOf } from '../lib/period'
import { useRemote } from '../lib/useRemote'
import { useToday } from '../lib/useToday'
import { countdown } from './Exams'
import { AddPlanButton, PlanList } from './plan-ui'
import { progressOf, streaks, totalOf } from './shared'
import { useStudy } from './StudyLayout'
import { useNow } from '../lib/useNow'

const COMING = 4

export function StudyOverview() {
  const { api, library, timer } = useStudy()
  const { subjects, chapters, weekStartsOn } = library
  const today = useToday()
  const now = useNow(false)
  const week = rangeOf('week', today, weekStartsOn)
  const since = addDays(today, -364)
  const until = week.to
  const remote = useRemote(
    useCallback(async () => {
      const [plans, totals, exams, assignments] = await Promise.all([api.plans(today, today), api.totals(since, until), api.exams(), api.assignments()])
      return { plans, totals, exams, assignments }
    }, [api, today, since, until]),
  )
  return (
    <RemoteView remote={remote}>
      {({ plans, totals, exams, assignments }) => {
        const ofToday = totals.filter((row) => row.day === today)
        const ofWeek = totals.filter((row) => row.day >= week.from && row.day <= week.to)
        const { current } = streaks(daysBetween(since, today), new Set(totals.filter((row) => row.studied > 0 && row.day <= today).map((row) => row.day)))
        const planned = totalOf(ofToday, 'planned')
        const nameOf = (id: string | null) => subjects.find((subject) => subject.id === id)?.name
        // Exams and deadlines together, the nearest first. What is overdue comes before everything.
        const coming = [
          ...exams.filter((exam) => Date.parse(exam.exam_at) >= now).map((exam) => ({ id: exam.id, title: exam.title, at: exam.exam_at, detail: ['Exam', exam.units ? `${progressOf([exam]).percent}% prepared` : nameOf(exam.subject_id)] })),
          ...assignments.flatMap((item) => (item.status !== 'done' && item.due_at ? [{ id: item.id, title: item.title, at: item.due_at, detail: ['Assignment', nameOf(item.subject_id)] }] : [])),
        ].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
        const active = subjects.filter((subject) => !subject.archived)
        const bars = bucketsOf('week', week).map(({ key, label }) => {
          const value = totalOf(ofWeek.filter((row) => row.day === key), 'studied')
          return { key, label, value, text: formatMinutes(value) }
        })
        if (!subjects.length && !totals.length && !exams.length && !assignments.length) {
          return (
            <EmptyState icon={BookOpen} title="Nothing here yet">
              <Link to="/study/subjects">Add your first subject</Link>, or <Link to="/study/timer">start the timer</Link>.
            </EmptyState>
          )
        }
        return (
          <div className="stack">
            <Card title="Study time" aside={<Link to="/study/sessions">History</Link>} className="month-card">
              <p className="left-over">
                <span>Studied today</span>
                <strong>{formatMinutes(totalOf(ofToday, 'studied'))}</strong>
              </p>
              <Figures
                figures={[
                  ['This week', formatMinutes(totalOf(ofWeek, 'studied'))],
                  ['Current streak', `${current} ${current === 1 ? 'day' : 'days'}`],
                ]}
              />
              {planned > 0 && <p className="muted">{`${formatMinutes(planned)} planned for today`}</p>}
            </Card>
            <div className="quick-links">
              {!timer && (
                <Link className="button primary" to="/study/timer">
                  <Play aria-hidden="true" />
                  Start studying
                </Link>
              )}
              <AddPlanButton day={today} onChange={remote.reload} />
            </div>
            <Card title="Today's plan" aside={<Link to="/study/planner">Planner</Link>}>
              {plans.length ? <PlanList plans={plans} onChange={remote.reload} /> : <p className="muted">Nothing planned for today.</p>}
            </Card>
            <Card title="Coming up" aside={<Link to="/study/exams">See all</Link>}>
              {coming.length ? (
                <ul className="records">
                  {coming.slice(0, COMING).map((item) => {
                    const late = Date.parse(item.at) < now
                    return (
                      <li key={item.id}>
                        <div>
                          <strong>{item.title}</strong>
                          <span>{item.detail.filter(Boolean).join(' · ')}</span>
                        </div>
                        <span className={late ? 'due late' : 'due'}>{late ? 'Overdue' : countdown(item.at, today, now)}</span>
                      </li>
                    )
                  })}
                </ul>
              ) : (
                <p className="muted">No exams or assignments ahead.</p>
              )}
            </Card>
            <div className="columns">
              <FoldCard title="Study time this week">
                {bars.every((bar) => !bar.value) && <p className="muted">No study time recorded this week yet.</p>}
                <BarChart bars={bars} max={Math.max(...bars.map((bar) => bar.value))} highlight={today} />
                <div className="sr-only">
                  <table>
                    <caption>Study time this week</caption>
                    <tbody>
                      {bars.map((bar) => (
                        <tr key={bar.key}>
                          <th scope="row">{formatDate(bar.key)}</th>
                          <td>{bar.text}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </FoldCard>
              <FoldCard title="Subject progress" aside={<Link to="/study/subjects">All subjects</Link>}>
                {active.length ? (
                  active.slice(0, 6).map((subject) => {
                    const progress = progressOf(chapters.filter((chapter) => chapter.subject_id === subject.id))
                    return <Meter key={subject.id} label={subject.name} value={progress.units ? `${progress.percent}%` : 'No chapters yet'} percent={progress.percent} />
                  })
                ) : (
                  <p className="muted">No subjects yet.</p>
                )}
              </FoldCard>
            </div>
          </div>
        )
      }}
    </RemoteView>
  )
}
