import { Download } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { BarChart } from '../components/BarChart'
import { PeriodNav } from '../components/PeriodNav'
import { Segments } from '../components/Tabs'
import { Card, Figures, Meter } from '../components/ui'
import { downloadFile, toCsv } from '../lib/csv'
import { formatDate, formatMinutes, formatNumber } from '../lib/format'
import { bucketsOf, rangeOf } from '../lib/period'
import { useToday } from '../lib/useToday'
import { useFitness } from './FitnessLayout'
import { BEST, bestOf, completedOf, count, formatBest, minutesOf, recordsOf, volumeOf, within } from './shared'

const PERIODS = { week: 'Week', month: 'Month', year: 'Year' }
const WEEKS = 12

export function FitnessReports() {
  const { data } = useFitness()
  const today = useToday()
  const [period, setPeriod] = useState<keyof typeof PERIODS>('month')
  const [day, setDay] = useState(today)
  const { weekStartsOn } = data
  const all = completedOf(data.workouts)
  const range = rangeOf(period, day, weekStartsOn)
  const workouts = within(all, range)
  const history = within(data.history, range)
  const minutes = minutesOf(workouts)
  const timed = workouts.filter((workout) => workout.minutes).length
  const records = recordsOf(data).filter((record) => record.row.performed_on >= range.from && record.row.performed_on <= range.to)
  const buckets = bucketsOf(period, range).map((bucket) => {
    const own = workouts.filter((workout) => (period === 'year' ? workout.performed_on.slice(0, 7) === bucket.key.slice(0, 7) : workout.performed_on === bucket.key))
    return { ...bucket, workouts: own.length, minutes: minutesOf(own) }
  })
  const weeks = Array.from({ length: WEEKS }, (_, index) => {
    const week = rangeOf('week', range.to < today ? range.to : today, weekStartsOn, index - WEEKS + 1)
    return { key: week.from, label: formatDate(week.from, { day: 'numeric', month: 'short' }), value: within(all, week).length }
  })
  const strength = data.exercises.flatMap((exercise) => {
    const own = history.filter((row) => row.exercise_id === exercise.id)
    const best = bestOf(exercise.kind, own)
    if (best === null) return []
    const before = bestOf(exercise.kind, data.history.filter((row) => row.exercise_id === exercise.id && row.performed_on < range.from))
    return [{ exercise, workouts: own.length, sets: own.reduce((total, row) => total + row.sets, 0), best, before }]
  })
  const groups = [...Map.groupBy(strength, (row) => row.exercise.muscle_group ?? 'No muscle group')].map(([name, rows]) => ({ name, sets: rows.reduce((total, row) => total + row.sets, 0) })).sort((a, b) => b.sets - a.sets)
  const allSets = groups.reduce((total, group) => total + group.sets, 0)
  const difference = (kind: keyof typeof BEST, best: number, before: number | null) => (before === null ? 'First result' : best === before ? 'Same' : `${best > before ? '+' : '-'}${formatBest(kind, Math.abs(best - before))}`)

  return (
    <div className="stack">
      <div className="toolbar">
        <Segments label="Period" options={PERIODS} value={period} onChange={setPeriod} />
      </div>
      <PeriodNav period={period} day={day} weekStartsOn={weekStartsOn} onChange={setDay} />
      <Card title="Training">
        <Figures
          figures={[
            ['Workouts', workouts.length],
            [`Previous ${period}`, within(all, rangeOf(period, day, weekStartsOn, -1)).length],
            ['Total time', formatMinutes(minutes)],
            ['Average time', timed ? formatMinutes(Math.round(minutes / timed)) : 'Not recorded'],
            ['Weight lifted', `${formatNumber(volumeOf(history))} kg`],
            ['Personal records', records.length],
          ]}
        />
      </Card>
      <div className="columns">
        <Card title="Workout time">
          {minutes ? (
            <>
              <div className={period === 'month' ? 'dense-chart' : undefined}>
                <BarChart max={Math.max(...buckets.map((bucket) => bucket.minutes))} bars={buckets.map((bucket) => ({ key: bucket.key, label: bucket.label, value: bucket.minutes, text: formatMinutes(bucket.minutes) }))} />
              </div>
              <HiddenTable caption="Workout time" columns={[period === 'year' ? 'Month' : 'Day', 'Workouts', 'Time']} rows={buckets.map((bucket) => [formatDate(bucket.key, period === 'year' ? { month: 'long' } : undefined), bucket.workouts, formatMinutes(bucket.minutes)])} />
            </>
          ) : (
            <p className="muted">No workout time was recorded in this {period}.</p>
          )}
        </Card>
        <Card title="Workouts per week">
          <div className="dense-chart">
            <BarChart max={Math.max(1, ...weeks.map((week) => week.value))} highlight={weeks.at(-1)?.key} bars={weeks.map((week) => ({ ...week, text: String(week.value) }))} />
          </div>
          <HiddenTable caption="Workouts per week" columns={['Week from', 'Workouts']} rows={weeks.map((week) => [formatDate(week.key), week.value])} />
        </Card>
      </div>
      <Card
        title="Strength progress"
        aside={
          <button
            className="small-button"
            type="button"
            disabled={!strength.length}
            onClick={() =>
              downloadFile(
                `syntra-fitness-${range.from}-to-${range.to}.csv`,
                toCsv([['Exercise', 'Muscle group', 'Workouts', 'Sets', 'Measure', 'Best', 'Best before', 'Unit'], ...strength.map(({ exercise, ...row }) => [exercise.name, exercise.muscle_group ?? '', row.workouts, row.sets, BEST[exercise.kind].label, row.best, row.before ?? '', BEST[exercise.kind].unit])]),
                'text/csv',
              )
            }
          >
            <Download aria-hidden="true" />
            Export CSV
          </button>
        }
      >
        {strength.length ? (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Exercise</th>
                  <th scope="col" className="number">
                    Sets
                  </th>
                  <th scope="col" className="number">
                    Best
                  </th>
                  <th scope="col" className="number">
                    Before
                  </th>
                  <th scope="col" className="number">
                    Change
                  </th>
                </tr>
              </thead>
              <tbody>
                {strength.map(({ exercise, sets, best, before }) => (
                  <tr key={exercise.id}>
                    <th scope="row">
                      <Link to={`/fitness/exercises/${exercise.id}`}>{exercise.name}</Link>
                    </th>
                    <td className="number">{sets}</td>
                    <td className="number">{formatBest(exercise.kind, best)}</td>
                    <td className="number">{before === null ? 'None' : formatBest(exercise.kind, before)}</td>
                    <td className="number">{difference(exercise.kind, best, before)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted">No sets were recorded in this {period}.</p>
        )}
      </Card>
      <div className="columns">
        <Card title="Sets by muscle group">
          {groups.length ? groups.map((group) => <Meter key={group.name} label={group.name} value={count(group.sets, 'set')} percent={Math.round((group.sets / allSets) * 100)} />) : <p className="muted">No sets were recorded in this {period}.</p>}
        </Card>
        <Card title="New personal records">
          {records.length ? (
            <ul className="records">
              {records.map(({ exercise, row, value, previous }) => (
                <li key={`${row.workout_id} ${exercise.id}`}>
                  <div>
                    <strong>{exercise.name}</strong>
                    <span>{`${formatBest(exercise.kind, value)}, before ${formatBest(exercise.kind, previous)}`}</span>
                  </div>
                  <time dateTime={row.performed_on}>{formatDate(row.performed_on, { day: 'numeric', month: 'short' })}</time>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">No records in this {period}.</p>
          )}
        </Card>
      </div>
    </div>
  )
}

/** The numbers of a chart for screen readers. */
function HiddenTable({ caption, columns, rows }: { caption: string; columns: string[]; rows: (string | number)[][] }) {
  return (
    <div className="sr-only">
      <table>
        <caption>{caption}</caption>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column} scope="col">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([head, ...cells]) => (
            <tr key={head}>
              <th scope="row">{head}</th>
              {cells.map((cell, index) => (
                <td key={index}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
