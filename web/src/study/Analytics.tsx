import { ChevronLeft, ChevronRight, Download } from 'lucide-react'
import { useCallback, useState } from 'react'
import { PairChart } from '../components/BarChart'
import { RemoteView } from '../components/RemoteView'
import { Segments, SubTabs } from '../components/Tabs'
import { BackLink, Card, Meter } from '../components/ui'
import { downloadFile, toCsv } from '../lib/csv'
import { addDays, formatDate, formatMinutes } from '../lib/format'
import { bucketsOf, daysBetween, rangeOf, titleOf } from '../lib/period'
import { useRemote } from '../lib/useRemote'
import { useToday } from '../lib/useToday'
import type { DayTotal } from './api'
import { progressOf, streaks, totalOf } from './shared'
import { STUDY_TIME, useStudy } from './StudyLayout'

const PERIODS = { week: 'Week', month: 'Month', year: 'Year' }
const WEEKS = 12

export function Analytics() {
  const { api, library } = useStudy()
  const { weekStartsOn, subjects, chapters } = library
  const today = useToday()
  const [period, setPeriod] = useState<keyof typeof PERIODS>('week')
  const [day, setDay] = useState(today)
  const range = rangeOf(period, day, weekStartsOn)
  const { from, to } = range
  const remote = useRemote(useCallback(() => api.totals(from, to), [api, from, to]))
  const yearAgo = addDays(today, -364)
  const recent = useRemote(useCallback(() => api.totals(yearAgo, today), [api, yearAgo, today]))
  const active = subjects.filter((subject) => !subject.archived)

  const exportCsv = (rows: DayTotal[]) =>
    downloadFile(
      `lifeora-study-report-${from}-to-${to}.csv`,
      toCsv([['Date', 'Subject', 'Planned minutes', 'Studied minutes'], ...rows.map((row) => [row.day, row.subject_name ?? 'No subject', row.planned, row.studied])]),
      'text/csv',
    )

  return (
    <div className="stack">
      <BackLink to="/study">Overview</BackLink>
      <SubTabs label="Study time" tabs={STUDY_TIME} />
      <div className="toolbar">
        <Segments label="Period" options={PERIODS} value={period} onChange={setPeriod} />
        <button className="button push" type="button" aria-label="Export CSV" disabled={!remote.data?.length} onClick={() => exportCsv(remote.data ?? [])}>
          <Download aria-hidden="true" />
          Export
        </button>
      </div>
      <div className="period-head">
        <button className="button" type="button" onClick={() => setDay(rangeOf(period, day, weekStartsOn, -1).from)} aria-label={`Previous ${period}`}>
          <ChevronLeft aria-hidden="true" />
        </button>
        <h2 aria-live="polite">{titleOf(period, range)}</h2>
        <button className="button" type="button" onClick={() => setDay(rangeOf(period, day, weekStartsOn, 1).from)} aria-label={`Next ${period}`}>
          <ChevronRight aria-hidden="true" />
        </button>
        {(today < from || today > to) && (
          <button className="button" type="button" onClick={() => setDay(today)}>
            Today
          </button>
        )}
      </div>
      <RemoteView remote={remote}>
        {(rows) => {
          const studied = totalOf(rows, 'studied')
          const planned = totalOf(rows, 'planned')
          const studyDays = new Set(rows.filter((row) => row.studied > 0).map((row) => row.day)).size
          const buckets = bucketsOf(period, range).map((bucket) => {
            const own = rows.filter((row) => (period === 'year' ? row.day.slice(0, 7) === bucket.key.slice(0, 7) : row.day === bucket.key))
            return { ...bucket, planned: totalOf(own, 'planned'), studied: totalOf(own, 'studied') }
          })
          const bySubject = [...Map.groupBy(rows, (row) => row.subject_id).values()]
            .map((own) => ({ id: own[0]?.subject_id ?? 'none', name: own[0]?.subject_name ?? 'No subject', planned: totalOf(own, 'planned'), studied: totalOf(own, 'studied') }))
            .sort((a, b) => b.studied - a.studied)
          return (
            <>
              <Card title="Summary">
                <dl className="summary compact">
                  <div>
                    <dt>Studied</dt>
                    <dd>{formatMinutes(studied)}</dd>
                  </div>
                  <div>
                    <dt>Planned</dt>
                    <dd>{formatMinutes(planned)}</dd>
                  </div>
                  <div>
                    <dt>Studied vs planned</dt>
                    <dd>{planned ? `${Math.round((studied / planned) * 100)}%` : 'Nothing planned'}</dd>
                  </div>
                  <div>
                    <dt>Days with study</dt>
                    <dd>{studyDays}</dd>
                  </div>
                </dl>
              </Card>
              {rows.length ? (
                <>
                  <Card title="Planned and actual study time">
                    <div className={period === 'month' ? 'dense-chart' : undefined}>
                      <PairChart
                        names={['Planned', 'Studied']}
                        max={Math.max(...buckets.flatMap((bucket) => [bucket.planned, bucket.studied]))}
                        pairs={buckets.map((bucket) => ({
                          key: bucket.key,
                          label: bucket.label,
                          first: { value: bucket.planned, text: formatMinutes(bucket.planned) },
                          second: { value: bucket.studied, text: formatMinutes(bucket.studied) },
                        }))}
                      />
                    </div>
                    <div className="sr-only">
                      <table>
                        <caption>Planned and actual study time</caption>
                        <thead>
                          <tr>
                            <th scope="col">{period === 'year' ? 'Month' : 'Day'}</th>
                            <th scope="col">Planned</th>
                            <th scope="col">Studied</th>
                          </tr>
                        </thead>
                        <tbody>
                          {buckets.map((bucket) => (
                            <tr key={bucket.key}>
                              <th scope="row">{formatDate(bucket.key, period === 'year' ? { month: 'long' } : undefined)}</th>
                              <td>{formatMinutes(bucket.planned)}</td>
                              <td>{formatMinutes(bucket.studied)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </Card>
                  <Card title="Time by subject">
                    <div className="table-scroll">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th scope="col">Subject</th>
                            <th scope="col" className="number">Planned</th>
                            <th scope="col" className="number">Studied</th>
                            <th scope="col" className="number">Share</th>
                          </tr>
                        </thead>
                        <tbody>
                          {bySubject.map((row) => (
                            <tr key={row.id}>
                              <th scope="row">{row.name}</th>
                              <td className="number">{formatMinutes(row.planned)}</td>
                              <td className="number">{formatMinutes(row.studied)}</td>
                              <td className="number">{studied ? `${Math.round((row.studied / studied) * 100)}%` : '0%'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </Card>
                </>
              ) : (
                <p className="muted">Nothing planned or studied in this {period}.</p>
              )}
            </>
          )
        }}
      </RemoteView>
      <div className="columns">
        <Card title="Study consistency">
          <RemoteView remote={recent}>{(rows) => <Consistency rows={rows} from={yearAgo} today={today} weekStartsOn={weekStartsOn} />}</RemoteView>
        </Card>
        <Card title="Chapter completion">
          {active.length ? (
            active.map((subject) => {
              const own = chapters.filter((chapter) => chapter.subject_id === subject.id)
              const { percent } = progressOf(own)
              return (
                <Meter key={subject.id} label={subject.name} value={own.length ? `${own.filter((c) => c.status === 'done').length} of ${own.length} chapters · ${percent}% of topics` : 'No chapters yet'} percent={percent} />
              )
            })
          ) : (
            <p className="muted">No subjects yet.</p>
          )}
        </Card>
      </div>
    </div>
  )
}

const LEVELS = [1, 60, 120, 240]

function Consistency({ rows, from, today, weekStartsOn }: { rows: DayTotal[]; from: string; today: string; weekStartsOn: number }) {
  const minutes = new Map([...Map.groupBy(rows, (row) => row.day)].map(([day, own]) => [day, totalOf(own, 'studied')]))
  const studied = new Set([...minutes].filter(([, value]) => value > 0).map(([day]) => day))
  const { current, longest } = streaks(daysBetween(from, today), studied)
  const days = daysBetween(rangeOf('week', today, weekStartsOn, 1 - WEEKS).from, today)
  const active = days.filter((day) => studied.has(day)).length
  return (
    <>
      <dl className="summary compact spaced-below">
        <div>
          <dt>Current streak</dt>
          <dd>{`${current} ${current === 1 ? 'day' : 'days'}`}</dd>
        </div>
        <div>
          <dt>Longest in a year</dt>
          <dd>{`${longest} ${longest === 1 ? 'day' : 'days'}`}</dd>
        </div>
      </dl>
      <div className="heatmap" aria-hidden="true">
        {days.map((day) => {
          const value = minutes.get(day) ?? 0
          return <span key={day} className={`level-${LEVELS.filter((level) => value >= level).length}`} title={`${formatDate(day)}: ${formatMinutes(value)}`} />
        })}
      </div>
      <p className="muted card-line">{`Studied on ${active} of the last ${days.length} days. Stronger colour means more time: under 1 h, then from 1, 2 and 4 h.`}</p>
    </>
  )
}
