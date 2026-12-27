import { Download } from 'lucide-react'
import { useCallback, useState } from 'react'
import { BarChart, PairChart } from '../components/BarChart'
import { PeriodNav } from '../components/PeriodNav'
import { RemoteView } from '../components/RemoteView'
import { Segments } from '../components/Tabs'
import { Card, Figures, HiddenTable, Meter } from '../components/ui'
import { downloadFile, toCsv } from '../lib/csv'
import { formatDate } from '../lib/format'
import { bucketsOf, rangeOf } from '../lib/period'
import { useRemote } from '../lib/useRemote'
import { useToday } from '../lib/useToday'
import type { DayTotals, Entry, Planned, TargetKey } from './api'
import { useFood } from './FoodLayout'
import { TARGETS, TARGET_KEYS, averageOf, count, formatValue, mealName, totalOf } from './shared'
import { byMeal } from './food-ui'

const PERIODS = { week: 'Week', month: 'Month', year: 'Year' }
type ReportPeriod = keyof typeof PERIODS

export function FoodReports() {
  const { api, data } = useFood()
  const today = useToday()
  const [period, setPeriod] = useState<ReportPeriod>('week')
  const [day, setDay] = useState(today)
  const { from, to } = rangeOf(period, day, data.weekStartsOn)
  const remote = useRemote(
    useCallback(async () => {
      const [days, entries, planned] = await Promise.all([api.days(from, to), api.entries(from, to), api.planned(from, to)])
      return { days, entries, planned }
    }, [api, from, to]),
  )
  return (
    <div className="stack">
      <div className="toolbar">
        <Segments label="Period" options={PERIODS} value={period} onChange={setPeriod} />
      </div>
      <PeriodNav period={period} day={day} weekStartsOn={data.weekStartsOn} onChange={setDay} />
      <RemoteView remote={remote}>{(loaded) => <Report {...loaded} period={period} range={{ from, to }} />}</RemoteView>
    </div>
  )
}

function Report({ days, entries, planned, period, range }: { days: DayTotals[]; entries: Entry[]; planned: Planned[]; period: ReportPeriod; range: { from: string; to: string } }) {
  const { data } = useFood()
  const today = useToday()
  const [shown, setShown] = useState<TargetKey>('calories')
  const none = <p className="muted">{`Nothing was recorded in this ${period}.`}</p>
  const unknown = days.reduce((total, row) => total + row.unknown, 0)
  const estimates = days.reduce((total, row) => total + row.estimates, 0)
  // A year shows the average of the recorded days in each month.
  const buckets = bucketsOf(period, range).map((bucket) => ({
    ...bucket,
    value: averageOf(days.filter((row) => (period === 'year' ? row.day.slice(0, 7) === bucket.key.slice(0, 7) : row.day === bucket.key)), shown),
  }))
  const known = days.flatMap((row) => row[shown] ?? [])
  const target = data.targets[shown]
  const meals = byMeal(entries).flatMap(({ meal, rows }) => (rows.length ? [{ name: mealName(meal), entries: rows.length, calories: totalOf(rows).calories }] : []))
  const allCalories = totalOf(entries).calories ?? 0
  const foods = [...Map.groupBy(entries.filter((row) => row.name), (row) => row.name ?? '')].map(([name, rows]) => ({ name, times: rows.length, calories: totalOf(rows).calories })).sort((a, b) => b.times - a.times || a.name.localeCompare(b.name))
  // Later days cannot be compared yet, and days without a plan would look like overeating.
  const due = planned.filter((row) => row.planned_on <= today)
  const compared = [...Map.groupBy(due, (row) => row.planned_on)].map(([day, rows]) => ({ day, planned: totalOf(rows).calories, eaten: days.find((row) => row.day === day)?.calories ?? null }))
  return (
    <>
      <Card title="Daily averages" aside={<span className="muted">{`${count(days.filter((row) => row.entries).length, 'day')} with food`}</span>}>
        <Figures figures={TARGET_KEYS.map((key) => [TARGETS[key].label, formatValue(key, averageOf(days, key))])} />
        <p className="muted spaced">Averages count only days on which the value was recorded.</p>
        {unknown > 0 && <p className="muted">{`${count(unknown, 'entry has', 'entries have')} no calories, so the figures may be too low.`}</p>}
        {estimates > 0 && <p className="muted">{`Includes ${count(estimates, 'estimate')}.`}</p>}
      </Card>
      <Card
        title="Day by day"
        aside={
          <button
            className="small-button"
            type="button"
            disabled={!days.length}
            onClick={() =>
              downloadFile(
                `syntra-nutrition-${range.from}-to-${range.to}.csv`,
                toCsv([['Date', 'Entries', ...TARGET_KEYS.map((key) => `${TARGETS[key].label} ${TARGETS[key].unit}`), 'Estimates', 'Entries without calories'], ...days.map((row) => [row.day, row.entries, ...TARGET_KEYS.map((key) => row[key] ?? ''), row.estimates, row.unknown])]),
                'text/csv',
              )
            }
          >
            <Download aria-hidden="true" />
            Export CSV
          </button>
        }
      >
        <div className="toolbar spaced-below">
          <label>
            Value
            <select value={shown} onChange={(event) => setShown(event.target.value as TargetKey)}>
              {TARGET_KEYS.map((key) => (
                <option key={key} value={key}>
                  {TARGETS[key].label}
                </option>
              ))}
            </select>
          </label>
        </div>
        {known.length ? (
          <>
            <div className={period === 'month' ? 'dense-chart' : undefined}>
              <BarChart max={Math.max(1, ...buckets.map((bucket) => bucket.value ?? 0))} bars={buckets.map((bucket) => ({ ...bucket, text: formatValue(shown, bucket.value) }))} />
            </div>
            <HiddenTable caption={TARGETS[shown].label} columns={[period === 'year' ? 'Month' : 'Day', period === 'year' ? 'Daily average' : 'Total']} rows={buckets.map((bucket) => [formatDate(bucket.key, period === 'year' ? { month: 'long' } : undefined), formatValue(shown, bucket.value)])} />
            {target && <p className="muted spaced">{`Target ${formatValue(shown, target)}: at or above it on ${known.filter((value) => value >= target).length} of ${count(known.length, 'recorded day')}.`}</p>}
          </>
        ) : (
          none
        )}
      </Card>
      <Card title="Planned and eaten">
        {due.length ? (
          <>
            <Figures
              figures={[
                ['Planned meals', due.length],
                ['Eaten as planned', due.filter((row) => row.eaten_id).length],
                ['Calories planned', formatValue('calories', totalOf(due).calories)],
                ['Calories eaten', formatValue('calories', compared.some((row) => row.eaten !== null) ? compared.reduce((total, row) => total + (row.eaten ?? 0), 0) : null)],
              ]}
            />
            <p className="muted spaced">Compares only days up to today that have a plan.</p>
            {period !== 'year' && (
              <>
                <PairChart
                  names={['Planned', 'Eaten']}
                  max={Math.max(1, ...compared.flatMap((row) => [row.planned ?? 0, row.eaten ?? 0]))}
                  pairs={compared.map((row) => ({
                    key: row.day,
                    label: formatDate(row.day, period === 'week' ? { weekday: 'short' } : { day: 'numeric' }),
                    first: { value: row.planned, text: formatValue('calories', row.planned) },
                    second: { value: row.eaten, text: formatValue('calories', row.eaten) },
                  }))}
                />
                <HiddenTable caption="Planned and eaten calories" columns={['Day', 'Planned', 'Eaten']} rows={compared.map((row) => [formatDate(row.day), formatValue('calories', row.planned), formatValue('calories', row.eaten)])} />
              </>
            )}
          </>
        ) : (
          <p className="muted">{`No meals were planned up to today in this ${period}.`}</p>
        )}
      </Card>
      <div className="columns">
        <Card title="Calories by meal">
          {meals.length ? meals.map((meal) => <Meter key={meal.name} label={meal.name} value={`${formatValue('calories', meal.calories)}, ${count(meal.entries, 'entry', 'entries')}`} percent={allCalories ? Math.round(((meal.calories ?? 0) / allCalories) * 100) : 0} />) : none}
        </Card>
        <Card title="Eaten most often">
          {foods.length ? (
            <ul className="records">
              {foods.slice(0, 8).map((food) => (
                <li key={food.name}>
                  <div>
                    <strong>{food.name}</strong>
                    <span>{formatValue('calories', food.calories)}</span>
                  </div>
                  <span className="muted">{count(food.times, 'time')}</span>
                </li>
              ))}
            </ul>
          ) : (
            none
          )}
        </Card>
      </div>
    </>
  )
}
