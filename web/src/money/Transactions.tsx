import { Download, Tags, Wallet } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Filters } from '../components/Phone'
import { RemoteView } from '../components/RemoteView'
import { Card, EmptyState } from '../components/ui'
import { PAYMENT_METHODS } from '../lib/amounts'
import { downloadFile, toCsv } from '../lib/csv'
import { useRemote, userMessage } from '../lib/useRemote'
import { useToday } from '../lib/useToday'
import type { Category, Filters as EntryFilters, Settings } from './api'
import { AddEntryButton, EntryList } from './EntryList'
import { useMoney } from './MoneyLayout'

const PAGE = 50
const FILTERS = ['search', 'type', 'category', 'method', 'from', 'to'] as const

export function Transactions() {
  const { api } = useMoney()
  const basics = useRemote(
    useCallback(async () => {
      const [settings, categories] = await Promise.all([api.settings(), api.categories()])
      return { settings, categories }
    }, [api]),
  )
  return <RemoteView remote={basics}>{(data) => <History {...data} />}</RemoteView>
}

function History({ settings, categories }: { settings: Settings; categories: Category[] }) {
  const { api } = useMoney()
  const today = useToday()
  const [params, setParams] = useSearchParams()
  const query = params.toString()
  const [typed, setTyped] = useState(params.get('search') ?? '')
  const [exporting, setExporting] = useState(false)
  const [failure, setFailure] = useState<string>()
  const limit = useRef(PAGE)

  const set = useCallback(
    (name: (typeof FILTERS)[number], value: string) =>
      setParams(
        (current) => {
          const next = new URLSearchParams(current)
          if (value) next.set(name, value)
          else next.delete(name)
          return next
        },
        { replace: true },
      ),
    [setParams],
  )
  // Waits for a pause in typing before asking the server.
  useEffect(() => {
    const timer = setTimeout(() => {
      if (typed.trim() !== (new URLSearchParams(query).get('search') ?? '')) set('search', typed.trim())
    }, 300)
    return () => clearTimeout(timer)
  }, [typed, query, set])

  const load = useCallback(async () => {
    // One extra row tells whether there are more to show.
    const rows = await api.entries(readFilters(query), limit.current + 1)
    return { entries: rows.slice(0, limit.current), more: rows.length > limit.current }
  }, [api, query])
  const remote = useRemote(load)

  const exportCsv = async () => {
    setExporting(true)
    setFailure(undefined)
    try {
      const rows = await api.entries(readFilters(query))
      downloadFile(
        `lifeora-transactions-${today}.csv`,
        toCsv([
          ['Date', 'Type', 'Category', 'Amount', 'Currency', 'Payment method', 'Note'],
          ...rows.map((row) => [
            row.occurred_on,
            row.type === 'income' ? 'Income' : 'Expense',
            row.category_name ?? '',
            row.amount,
            row.currency,
            row.payment_method ? PAYMENT_METHODS[row.payment_method] : '',
            row.notes,
          ]),
        ]),
        'text/csv',
      )
    } catch (error) {
      setFailure(userMessage(error))
    } finally {
      setExporting(false)
    }
  }
  const filtered = FILTERS.some((name) => params.get(name))
  const select = (label: string, name: (typeof FILTERS)[number], options: [string, string][]) => (
    <label>
      {label}
      <select value={params.get(name) ?? ''} onChange={(event) => set(name, event.target.value)}>
        <option value="">All</option>
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </label>
  )

  return (
    <div className="stack">
      <div className="toolbar">
        <Filters inUse={FILTERS.map((name) => params.get(name))}>
          <label>
            Search
            <input type="search" value={typed} onChange={(event) => setTyped(event.target.value)} placeholder="Note, category or amount" />
          </label>
          {select('Type', 'type', [
            ['expense', 'Expenses'],
            ['income', 'Income'],
          ])}
          {select('Category', 'category', [['none', 'No category'], ...categories.map((c): [string, string] => [c.id, c.type === 'income' ? `${c.name} (income)` : c.name])])}
          {select('Payment method', 'method', Object.entries(PAYMENT_METHODS))}
          <label>
            From
            <input type="date" value={params.get('from') ?? ''} onChange={(event) => set('from', event.target.value)} />
          </label>
          <label>
            To
            <input type="date" value={params.get('to') ?? ''} onChange={(event) => set('to', event.target.value)} />
          </label>
          {filtered && (
            <button
              className="button"
              type="button"
              onClick={() => {
                setTyped('')
                setParams({}, { replace: true })
              }}
            >
              Clear filters
            </button>
          )}
          <button className="button" type="button" onClick={exportCsv} disabled={exporting || !remote.data?.entries.length}>
            <Download aria-hidden="true" />
            Export CSV
          </button>
          <Link className="button" to="/money/categories">
            <Tags aria-hidden="true" />
            Categories
          </Link>
        </Filters>
        <AddEntryButton categories={categories} currency={settings.currency} onChange={remote.reload} />
      </div>
      {failure && (
        <p className="error" role="alert">
          {failure}
        </p>
      )}
      <RemoteView remote={remote}>
        {({ entries, more }) =>
          entries.length ? (
            <Card title={filtered ? 'Matching entries' : 'All entries'} aside={<span className="muted">{more ? `Latest ${entries.length}` : `${entries.length} ${entries.length === 1 ? 'entry' : 'entries'}`}</span>}>
              <EntryList entries={entries} more={more} categories={categories} onChange={remote.reload} />
              {more && (
                <button
                  className="button"
                  type="button"
                  onClick={() => {
                    limit.current += PAGE
                    remote.reload()
                  }}
                >
                  Show more
                </button>
              )}
            </Card>
          ) : (
            <EmptyState icon={Wallet} title={filtered ? 'No matching entries' : 'No entries yet'}>
              {filtered ? 'Change or clear the filters.' : 'Add your first income or expense.'}
            </EmptyState>
          )
        }
      </RemoteView>
    </div>
  )
}

function readFilters(query: string): EntryFilters {
  const params = new URLSearchParams(query)
  // Anything that is not a real choice in a hand-edited address is ignored.
  const valid = { type: /^(income|expense)$/, category: /^(none|[0-9a-f-]{36})$/i, method: /^(cash|bank|mobile_banking)$/, from: /^\d{4}-\d{2}-\d{2}$/, to: /^\d{4}-\d{2}-\d{2}$/, search: /./ }
  return Object.fromEntries(FILTERS.map((name) => [name, params.get(name)]).filter(([name, value]) => value && valid[name as (typeof FILTERS)[number]].test(value)))
}
