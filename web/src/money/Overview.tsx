import { ChevronLeft, ChevronRight, Download } from 'lucide-react'
import { useCallback, useState } from 'react'
import { Link } from 'react-router'
import { FoldCard, useAsked } from '../components/Phone'
import { BarChart } from '../components/BarChart'
import { RemoteView } from '../components/RemoteView'
import { Segments } from '../components/Tabs'
import { Card, Meter } from '../components/ui'
import { PAYMENT_METHODS, sum } from '../lib/amounts'
import { downloadFile, toCsv } from '../lib/csv'
import { formatDate, formatMoney } from '../lib/format'
import { useRemote } from '../lib/useRemote'
import { useToday } from '../lib/useToday'
import type { Category, EntryType, Settings, Total } from './api'
import { AddEntryButton, EntryList } from './EntryList'
import { useMoney } from './MoneyLayout'
import { PERIODS, bucketsOf, rangeOf, titleOf, type Period } from '../lib/period'

const LATEST = 5

export function MoneyOverview() {
  const { api } = useMoney()
  const basics = useRemote(
    useCallback(async () => {
      const [settings, categories] = await Promise.all([api.settings(), api.categories()])
      return { settings, categories }
    }, [api]),
  )
  return <RemoteView remote={basics}>{(data) => <PeriodReport {...data} />}</RemoteView>
}

/** Adds up rows that share a name, largest first. */
function groupTotals(rows: Total[], nameOf: (row: Total) => string) {
  const total = sum(rows.map((row) => row.total))
  return [...Map.groupBy(rows, nameOf)]
    .map(([name, items]) => {
      const amount = sum(items.map((row) => row.total))
      return { name, amount, entries: items.reduce((count, row) => count + row.entries, 0), share: total ? Math.round((amount / total) * 100) : 0 }
    })
    .sort((a, b) => b.amount - a.amount)
}

function PeriodReport({ settings, categories }: { settings: Settings; categories: Category[] }) {
  const { api } = useMoney()
  const today = useToday()
  const adding = useAsked('add')
  const [period, setPeriod] = useState<Period>('month')
  const [day, setDay] = useState(today)
  const [type, setType] = useState<EntryType>('expense')
  const [chosen, setChosen] = useState<string>()
  const weekStart = settings.week_starts_on
  const range = rangeOf(period, day, weekStart)
  const remote = useRemote(
    useCallback(async () => {
      const now = rangeOf(period, day, weekStart)
      const before = rangeOf(period, day, weekStart, -1)
      const [totals, previous, latest] = await Promise.all([
        api.totals(now.from, now.to, period === 'year'),
        api.totals(before.from, before.to, true),
        api.entries({ from: now.from, to: now.to }, LATEST),
      ])
      return { totals, previous, latest }
    }, [api, period, day, weekStart]),
  )
  const move = (offset: number) => setDay(rangeOf(period, day, weekStart, offset).from)
  const isNow = range.from <= today && today <= range.to
  const currencies = [...new Set((remote.data?.totals ?? []).map((row) => row.currency))].sort()
  const currency = chosen && currencies.includes(chosen) ? chosen : currencies.includes(settings.currency) ? settings.currency : (currencies[0] ?? settings.currency)
  const show = (amount: number) => formatMoney(amount, currency)

  return (
    <div className="stack">
      <div className="toolbar">
        <Segments label="Period" options={PERIODS} value={period} onChange={setPeriod} />
        {currencies.length > 1 && (
          <label>
            Currency
            <select value={currency} onChange={(event) => setChosen(event.target.value)}>
              {currencies.map((code) => (
                <option key={code}>{code}</option>
              ))}
            </select>
          </label>
        )}
        <AddEntryButton startOpen={adding} categories={categories} currency={settings.currency} onChange={remote.reload} />
      </div>
      <div className="period-head">
        <button className="button" type="button" onClick={() => move(-1)} aria-label={`Previous ${period}`}>
          <ChevronLeft aria-hidden="true" />
        </button>
        <h2 aria-live="polite">{titleOf(period, range)}</h2>
        <button className="button" type="button" onClick={() => move(1)} aria-label={`Next ${period}`}>
          <ChevronRight aria-hidden="true" />
        </button>
        {!isNow && (
          <button className="button" type="button" onClick={() => setDay(today)}>
            Today
          </button>
        )}
      </div>
      <RemoteView remote={remote}>
        {({ totals, previous, latest }) => {
          const amountOf = (rows: Total[], wanted: EntryType) => sum(rows.filter((row) => row.type === wanted && row.currency === currency).map((row) => row.total))
          const income = amountOf(totals, 'income')
          const expenses = amountOf(totals, 'expense')
          const change = sum([expenses, -amountOf(previous, 'expense')])
          const rows = totals.filter((row) => row.type === type && row.currency === currency)
          const word = type === 'expense' ? 'expenses' : 'income'
          const byCategory = groupTotals(rows, (row) => row.category_name ?? 'No category')
          const byMethod = groupTotals(rows, (row) => (row.payment_method ? PAYMENT_METHODS[row.payment_method] : 'Not recorded'))
          const bars = bucketsOf(period, range).map(({ key, label }) => {
            const value = sum(rows.filter((row) => row.bucket === key).map((row) => row.total))
            return { key, label, value, text: show(value) }
          })
          const exportCategories = () =>
            downloadFile(
              `lifeora-${word}-by-category-${range.from}-to-${range.to}.csv`,
              toCsv([['Category', 'Entries', 'Amount', 'Currency', 'Share %'], ...byCategory.map((row) => [row.name, row.entries, row.amount, currency, row.share])]),
              'text/csv',
            )
          return (
            <>
              <Card title="Summary">
                <dl className="summary">
                  <div>
                    <dt>Income</dt>
                    <dd>{show(income)}</dd>
                  </div>
                  <div>
                    <dt>Expenses</dt>
                    <dd>{show(expenses)}</dd>
                  </div>
                  <div>
                    <dt>Balance</dt>
                    <dd>{show(sum([income, -expenses]))}</dd>
                  </div>
                  <div>
                    <dt>Spending vs previous {period}</dt>
                    <dd>{change === 0 ? 'Same' : `${show(Math.abs(change))} ${change > 0 ? 'more' : 'less'}`}</dd>
                  </div>
                </dl>
              </Card>
              {latest.length > 0 && (
                <Card title="Latest in this period" aside={<Link to={`/money/transactions?from=${range.from}&to=${range.to}`}>See all</Link>}>
                  <EntryList entries={latest} categories={categories} onChange={remote.reload} />
                </Card>
              )}
              <Segments label="Show" options={{ expense: 'Expenses', income: 'Income' }} value={type} onChange={setType} />
              {rows.length ? (
                <>
                  {period !== 'day' && (
                    <Card title={type === 'expense' ? 'Expenses over time' : 'Income over time'}>
                      <div className={period === 'month' ? 'dense-chart' : undefined}>
                        <BarChart bars={bars} max={Math.max(...bars.map((bar) => bar.value))} highlight={period === 'year' ? `${today.slice(0, 7)}-01` : today} />
                      </div>
                      <div className="sr-only">
                        <table>
                          <caption>{type === 'expense' ? 'Expenses over time' : 'Income over time'}</caption>
                          <tbody>
                            {bars.map((bar) => (
                              <tr key={bar.key}>
                                <th scope="row">{formatDate(bar.key, period === 'year' ? { month: 'long' } : undefined)}</th>
                                <td>{bar.text}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </Card>
                  )}
                  <div className="columns">
                    <Card
                      title="By category"
                      aside={
                        <button className="small-button" type="button" onClick={exportCategories} aria-label="Export category report as CSV">
                          <Download aria-hidden="true" />
                          Export
                        </button>
                      }
                    >
                      {byCategory.map((row) => (
                        <Meter key={row.name} label={row.name} value={`${show(row.amount)} · ${row.share}%`} percent={row.share} />
                      ))}
                    </Card>
                    <FoldCard title="By payment method">
                      {byMethod.map((row) => (
                        <Meter key={row.name} label={row.name} value={`${show(row.amount)} · ${row.share}%`} percent={row.share} />
                      ))}
                    </FoldCard>
                  </div>
                </>
              ) : (
                <p className="muted">{`No ${word} in this ${period}.`}</p>
              )}
            </>
          )
        }}
      </RemoteView>
    </div>
  )
}
