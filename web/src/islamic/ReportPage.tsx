import { useCallback, useState } from 'react'
import { BarChart } from '../components/BarChart'
import { PeriodNav } from '../components/PeriodNav'
import { RemoteView } from '../components/RemoteView'
import { Segments } from '../components/Tabs'
import { Card, Figures, HiddenTable, Meter } from '../components/ui'
import { sum } from '../lib/amounts'
import { addDays, formatDate, formatNumber } from '../lib/format'
import { bucketsOf, dayCount, rangeOf } from '../lib/period'
import { useRemote } from '../lib/useRemote'
import { useToday } from '../lib/useToday'
import { useIslamic } from './IslamicLayout'
import { countPrayers, EXTRA, FARD, isFard, streakOf } from './shared'

const SPANS = { week: 'Week', month: 'Month', year: 'Year' }
type ReportSpan = keyof typeof SPANS

export function ReportPage() {
  const { api } = useIslamic()
  const today = useToday()
  const [span, setSpan] = useState<ReportSpan>('week')
  const [day, setDay] = useState(today)
  const remote = useRemote(
    useCallback(async () => {
      const weekStartsOn = await api.weekStartsOn()
      const { from, to } = rangeOf(span, day, weekStartsOn)
      const [first, prayers, recent, counts, readings, fasts, logs, after] = await Promise.all([
        api.firstPrayer(),
        api.prayers(from, to),
        api.prayers(addDays(today, -365), today),
        api.counts(from, to),
        api.readings(from, to),
        api.fasts(from, to),
        api.amalLogs(from, to),
        api.prayerAmal(from, to),
      ])
      return { weekStartsOn, span, from, to, first, prayers, streak: streakOf(recent, today), counts, readings, fasts, logs, after }
    }, [api, span, day, today]),
  )
  return (
    <div className="stack">
      <Segments label="Period" options={SPANS} value={span} onChange={setSpan} />
      <RemoteView remote={remote}>
        {(data) => {
          // Days before the first mark and those still to come say nothing.
          const begin = data.first && data.first > data.from ? data.first : data.from
          const end = data.to < today ? data.to : addDays(today, -1)
          const past = data.first ? Math.max(0, dayCount(begin, end) + 1) : 0
          const { each, jamaat, alone, qaza, open } = countPrayers(data.prayers, past, today)
          const prayed = jamaat + alone + qaza
          const all = prayed + open
          const fard = data.prayers.filter((row) => isFard(row.prayer))
          const buckets = bucketsOf(data.span, data).map(({ key, label }) => ({ key, label, value: fard.filter((row) => (data.span === 'year' ? row.prayed_on.slice(0, 7) === key.slice(0, 7) : row.prayed_on === key)).length }))
          const extras = (Object.keys(EXTRA) as (keyof typeof EXTRA)[]).map((prayer) => ({ prayer, times: data.prayers.filter((row) => row.prayer === prayer).length })).filter((row) => row.times)
          const highlight = data.span === 'year' ? `${today.slice(0, 7)}-01` : today
          return (
            <>
              <PeriodNav period={span} day={day} weekStartsOn={data.weekStartsOn} onChange={setDay} />
              <Card title="Five prayers" aside={<span className="muted">{data.streak ? `${data.streak} full ${data.streak === 1 ? 'day' : 'days'} in a row` : ''}</span>}>
                {all ? (
                  <>
                    <Figures
                      figures={[
                        ['In jamaat', jamaat],
                        ['Alone', alone],
                        ['Qaza', qaza],
                        ['Not marked', open],
                      ]}
                    />
                    <div className={data.span === 'month' ? 'spaced dense-chart' : 'spaced'}>
                      <BarChart max={Math.max(5, ...buckets.map((bar) => bar.value))} highlight={highlight} bars={buckets.map((bar) => ({ ...bar, text: String(bar.value) }))} />
                    </div>
                    <HiddenTable caption="Prayers marked" columns={[data.span === 'year' ? 'Month' : 'Day', 'Prayers']} rows={buckets.map((bar) => [data.span === 'year' ? bar.label : formatDate(bar.key), bar.value])} />
                    <div className="spaced">
                      {each.map(({ prayer, jamaat: together, alone: single, qaza: late, open: left }) => {
                        const count = together + single + late
                        const of = count + left
                        return <Meter key={prayer} label={FARD[prayer]} value={`${count} of ${of}${together ? `, ${together} in jamaat` : ''}`} percent={of ? Math.round((count / of) * 100) : 0} />
                      })}
                    </div>
                  </>
                ) : (
                  <p className="muted">Nothing marked in this time. Mark a prayer and it is counted here.</p>
                )}
              </Card>
              <Card title="Everything else">
                <Figures
                  figures={[
                    ['Extra prayers', sum(extras.map((row) => row.times))],
                    // Only counted by earlier versions.
                    ...(data.counts.length ? [['Tasbih', formatNumber(sum(data.counts.map((row) => row.amount)))] as [string, string]] : []),
                    ['Quran pages', formatNumber(sum(data.readings.map((row) => row.pages)))],
                    ['Fasts', data.fasts.length],
                    ['Daily amal', data.logs.length],
                    ['Amal after prayer', formatNumber(sum(data.after.map((row) => row.done.length)))],
                  ]}
                />
                {extras.length > 0 && <p className="muted spaced">{extras.map((row) => `${EXTRA[row.prayer]} ${row.times}`).join(', ')}</p>}
              </Card>
            </>
          )
        }}
      </RemoteView>
    </div>
  )
}
