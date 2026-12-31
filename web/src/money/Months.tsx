import { ChevronDown, Download } from 'lucide-react'
import { useCallback, useState } from 'react'
import { ConfirmButton } from '../components/Modal'
import { FoldCard } from '../components/Phone'
import { RemoteView } from '../components/RemoteView'
import { SubTabs } from '../components/Tabs'
import { BackLink, Card } from '../components/ui'
import { PAYMENT_METHODS, PLACES, formatMonth, sum } from '../lib/amounts'
import { downloadFile, toCsv } from '../lib/csv'
import { formatDate, formatMoney } from '../lib/format'
import { rangeOf } from '../lib/period'
import { useRemote } from '../lib/useRemote'
import { useToday } from '../lib/useToday'
import type { Count, Month } from './api'
import { CountButton, differenceOf } from './CountButton'
import { MoveButton } from './MoveButton'
import { PlaceFigures } from './PlaceFigures'
import { REPORTS, useMoney } from './MoneyLayout'
import { groupTotals, netOf } from './shared'

const MOVED = 10
const signed = (amount: number, currency: string) => `${amount > 0 ? '+' : ''}${formatMoney(amount, currency)}`

/** Every month in one line: what it left, starting at zero, and the savings at its end. */
export function Months() {
  const { api } = useMoney()
  const today = useToday()
  const remote = useRemote(
    useCallback(async () => {
      const [settings, months, counts, places, transfers] = await Promise.all([api.settings(), api.months(today), api.counts(), api.places(today), api.transfers(MOVED)])
      return { currency: settings.currency, months: months.toReversed(), counts: counts.filter((count) => count.currency === settings.currency), places, transfers }
    }, [api, today]),
  )
  return (
    <div className="stack">
      <BackLink to="/money">Overview</BackLink>
      <SubTabs label="Reports" tabs={REPORTS} />
      <RemoteView remote={remote}>
        {({ currency, months, counts, places, transfers }) => {
          const now = months[0]?.closing ?? null
          return (
            <>
              <Card title="Total savings" className="month-card">
                {now === null ? (
                  <p className="card-line">Say once how much you have now. From then on, what each month leaves is added by itself.</p>
                ) : (
                  <p className="left-over">
                    <span>By your entries</span>
                    <strong>{formatMoney(now, currency)}</strong>
                  </p>
                )}
                {places && <PlaceFigures places={places} currency={currency} />}
                {now !== null && !places && <p className="card-line">Count once more to see cash, bank and mobile banking apart.</p>}
                <div className="actions">
                  <CountButton label={now === null ? 'Enter it' : 'Count my money'} className={now === null ? 'button primary' : 'button'} expected={now} places={places} currency={currency} today={today} onChange={remote.reload} />
                  {places && <MoveButton currency={currency} today={today} onChange={remote.reload} />}
                </div>
              </Card>
              {months.length > 0 && (
                <Card
                  title="Month by month"
                  aside={
                    <button className="small-button" type="button" aria-label="Export months as CSV" onClick={() => exportMonths(months, currency)}>
                      <Download aria-hidden="true" />
                      Export
                    </button>
                  }
                >
                  <div className="months">
                    {months.map((month) => (
                      <MonthLine key={month.month} month={month} currency={currency} counts={counts.filter((count) => count.counted_on.startsWith(month.month.slice(0, 7)))} onChange={remote.reload} />
                    ))}
                  </div>
                </Card>
              )}
              {transfers.length > 0 && (
                <FoldCard title="Moved money">
                  <ul className="records">
                    {transfers.map((transfer) => (
                      <li key={transfer.id}>
                        <div>
                          <strong>{formatMoney(transfer.amount, transfer.currency)}</strong>
                          <span>{`${PAYMENT_METHODS[transfer.from_place]} to ${PAYMENT_METHODS[transfer.to_place]}, ${formatDate(transfer.moved_on)}`}</span>
                        </div>
                        <ConfirmButton
                          className="small-button"
                          label="Delete"
                          ariaLabel={`Delete move: ${formatMoney(transfer.amount, transfer.currency)}, ${formatDate(transfer.moved_on)}`}
                          title="Delete move"
                          message="The money goes back to where it was."
                          onConfirm={async () => {
                            await api.removeTransfer(transfer.id)
                            remote.reload()
                          }}
                        />
                      </li>
                    ))}
                  </ul>
                </FoldCard>
              )}
            </>
          )
        }}
      </RemoteView>
    </div>
  )
}

function MonthLine({ month, currency, counts, onChange }: { month: Month; currency: string; counts: Count[]; onChange: () => void }) {
  const [open, setOpen] = useState(false)
  const net = netOf(month)
  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>
        <span>
          <strong>{formatMonth(month.month)}</strong>
          {month.closing !== null && <span className="muted">{`Savings ${formatMoney(month.closing, currency)}`}</span>}
          {month.difference !== 0 && <span className={month.difference < 0 ? 'late' : 'muted'}>{differenceOf(month.difference, currency)}</span>}
        </span>
        <strong className={net < 0 ? 'month-state late' : 'month-state'}>{signed(net, currency)}</strong>
        <ChevronDown aria-hidden="true" />
      </summary>
      {open && <MonthDetails month={month} currency={currency} counts={counts} onChange={onChange} />}
    </details>
  )
}

function MonthDetails({ month, currency, counts, onChange }: { month: Month; currency: string; counts: Count[]; onChange: () => void }) {
  const { api } = useMoney()
  const today = useToday()
  const remote = useRemote(
    useCallback(async () => {
      const { to } = rangeOf('month', month.month, 0)
      return api.totals(month.month, to < today ? to : today, true)
    }, [api, month.month, today]),
  )
  const show = (amount: number) => formatMoney(amount, currency)
  const saved = month.income > 0 ? Math.round((sum([month.income, -month.expense]) / month.income) * 100) : undefined
  return (
    <RemoteView remote={remote}>
      {(totals) => {
        const parts = (type: 'income' | 'expense') =>
          groupTotals(
            totals.filter((row) => row.type === type && row.currency === currency),
            (row) => row.category_name ?? 'No category',
          )
        const others = [...new Set(totals.map((row) => row.currency))].filter((code) => code !== currency).sort()
        const isNow = month.month.slice(0, 7) === today.slice(0, 7)
        // Loans and differences only take a line when there are any.
        const lines: [string, string, { name: string; amount: number }[]?][] = [
          ['Income', signed(month.income, currency), parts('income')],
          ['Expenses', signed(-month.expense, currency), parts('expense')],
          ...(
            [
              ['Loans given', -month.lent],
              ['Loans returned to me', month.returned],
              ['Borrowed', month.borrowed],
              ['Paid back', -month.paid_back],
            ] as [string, number][]
          )
            .filter(([, amount]) => amount !== 0)
            .map(([label, amount]): [string, string] => [label, signed(amount, currency)]),
          [isNow ? 'Left this month' : 'Left at the end', signed(netOf(month), currency)],
          ...(month.closing === null
            ? []
            : ([
                ['Savings before', show(sum([month.closing, -netOf(month), -month.difference]))],
                ...(month.difference === 0 ? [] : [[month.difference < 0 ? 'Missing' : 'More than expected', signed(month.difference, currency)]]),
                [isNow ? 'Savings now' : 'Savings after', show(month.closing)],
              ] as [string, string][])),
        ]
        return (
          <div className="month-sum">
            <dl>
              {lines.map(([label, value, inside]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                  {inside?.map((part) => (
                    <dd key={part.name} className="inside">
                      <span>{part.name}</span>
                      <span>{show(part.amount)}</span>
                    </dd>
                  ))}
                </div>
              ))}
            </dl>
            {saved !== undefined && <p className="muted">{saved >= 0 ? `${saved}% of the income was not spent.` : 'More was spent than came in.'}</p>}
            {others.length > 0 && <p className="muted">{`Entries in ${others.join(', ')} are not counted here.`}</p>}
            {counts.length > 0 && (
              <ul className="records">
                {counts.map((count) => (
                  <li key={count.id}>
                    <div>
                      <strong>{`Counted ${show(count.amount)}`}</strong>
                      <span>{[formatDate(count.counted_on), count.cash !== null && PLACES.map((place) => `${PAYMENT_METHODS[place]} ${show(count[place] ?? 0)}`).join(', '), count.difference !== null && differenceOf(count.difference, currency)].filter(Boolean).join(', ')}</span>
                    </div>
                    <ConfirmButton
                      className="small-button"
                      label="Delete"
                      ariaLabel={`Delete count: ${show(count.amount)}, ${formatDate(count.counted_on)}`}
                      title="Delete count"
                      message="This count will be deleted. Your entries stay as they are."
                      onConfirm={async () => {
                        await api.removeCount(count.id)
                        onChange()
                      }}
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>
        )
      }}
    </RemoteView>
  )
}

function exportMonths(months: Month[], currency: string) {
  downloadFile(
    'lifeora-month-by-month.csv',
    toCsv([
      ['Month', 'Savings before', 'Income', 'Expenses', 'Loans given', 'Loans returned', 'Borrowed', 'Paid back', 'Difference when counted', 'Left', 'Savings after', 'Currency'],
      ...months
        .toReversed()
        .map((month) => [
          month.month.slice(0, 7),
          month.closing === null ? '' : sum([month.closing, -netOf(month), -month.difference]),
          month.income,
          month.expense,
          month.lent,
          month.returned,
          month.borrowed,
          month.paid_back,
          month.difference,
          netOf(month),
          month.closing ?? '',
          currency,
        ]),
    ]),
    'text/csv',
  )
}
