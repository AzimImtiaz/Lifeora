import { useCallback } from 'react'
import { Link } from 'react-router'
import { BarChart } from '../components/BarChart'
import { RemoteView } from '../components/RemoteView'
import { Card, EmptyState, Meter } from '../components/ui'
import { BookOpen } from 'lucide-react'
import { addDays, formatDate, formatMinutes, localDay } from '../lib/format'
import { bucketsOf, daysBetween, rangeOf } from '../lib/period'
import { useRemote } from '../lib/useRemote'
import { useToday } from '../lib/useToday'
import { countdown } from './Exams'
import { AddPlanButton, PlanList } from './plan-ui'
import { progressOf, streaks, totalOf } from './shared'
import { useStudy } from './StudyLayout'
import { useNow } from '../lib/useNow'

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
        const upcoming = exams.filter((exam) => Date.parse(exam.exam_at) >= now).slice(0, 3)
        const due = assignments.filter((item) => item.status !== 'done' && item.due_at).slice(0, 4)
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
            <Card title="Study time" aside={!timer && <Link to="/study/timer">Start timer</Link>}>
              <dl className="summary compact">
                <div>
                  <dt>Today</dt>
                  <dd>{formatMinutes(totalOf(ofToday, 'studied'))}</dd>
                </div>
                <div>
                  <dt>Planned today</dt>
                  <dd>{formatMinutes(totalOf(ofToday, 'planned'))}</dd>
                </div>
                <div>
                  <dt>This week</dt>
                  <dd>{formatMinutes(totalOf(ofWeek, 'studied'))}</dd>
                </div>
                <div>
                  <dt>Current streak</dt>
                  <dd>{`${current} ${current === 1 ? 'day' : 'days'}`}</dd>
                </div>
              </dl>
            </Card>
            <Card title="Today's plan" aside={<AddPlanButton className="small-button" day={today} onChange={remote.reload} />}>
              {plans.length ? <PlanList plans={plans} onChange={remote.reload} /> : <p className="muted">Nothing planned for today.</p>}
            </Card>
            <div className="columns">
              <Card title="Upcoming exams" aside={<Link to="/study/exams">All exams</Link>}>
                {upcoming.length ? (
                  <ul className="records">
                    {upcoming.map((exam) => (
                      <li key={exam.id}>
                        <div>
                          <strong>{exam.title}</strong>
                          <span>{exam.units ? `${progressOf([exam]).percent}% prepared` : formatDate(localDay(exam.exam_at))}</span>
                        </div>
                        <strong className="countdown">{countdown(exam.exam_at, today, now)}</strong>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="muted">No upcoming exams.</p>
                )}
              </Card>
              <Card title="Assignments due" aside={<Link to="/study/exams">All assignments</Link>}>
                {due.length ? (
                  <ul className="records">
                    {due.map((item) => {
                      const late = Date.parse(item.due_at ?? '') < now
                      return (
                        <li key={item.id}>
                          <div>
                            <strong>{item.title}</strong>
                            <span>{subjects.find((subject) => subject.id === item.subject_id)?.name ?? 'No subject'}</span>
                          </div>
                          <span className={late ? 'due late' : 'due'}>{late ? 'Overdue' : countdown(item.due_at ?? '', today, now)}</span>
                        </li>
                      )
                    })}
                  </ul>
                ) : (
                  <p className="muted">Nothing is due.</p>
                )}
              </Card>
              <Card title="Study time this week">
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
              </Card>
              <Card title="Subject progress" aside={<Link to="/study/subjects">All subjects</Link>}>
                {active.length ? (
                  active.slice(0, 6).map((subject) => {
                    const progress = progressOf(chapters.filter((chapter) => chapter.subject_id === subject.id))
                    return <Meter key={subject.id} label={subject.name} value={progress.units ? `${progress.percent}%` : 'No chapters yet'} percent={progress.percent} />
                  })
                ) : (
                  <p className="muted">No subjects yet.</p>
                )}
              </Card>
            </div>
          </div>
        )
      }}
    </RemoteView>
  )
}
