import type { SupabaseClient } from '@supabase/supabase-js'
import { ArrowDown, ArrowUp, Download, NotebookPen, Plus } from 'lucide-react'
import { useCallback, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useAuth } from '../auth/context'
import { BarChart } from '../components/BarChart'
import { ConfirmButton, ModalButton } from '../components/Modal'
import { PeriodNav } from '../components/PeriodNav'
import { Filters, RowActions, useAsked } from '../components/Phone'
import { RemoteView } from '../components/RemoteView'
import { Segments } from '../components/Tabs'
import { BackLink, Card, EmptyState, Failure, Figures, Meter, PageHeader } from '../components/ui'
import { check } from '../lib/database'
import { downloadFile, toCsv } from '../lib/csv'
import { formatDate, formatNumber } from '../lib/format'
import { bucketsOf, rangeOf, type Period } from '../lib/period'
import { useAction } from '../lib/useAction'
import { UserError, useRemote } from '../lib/useRemote'
import { useToday } from '../lib/useToday'
import { createTrackersApi, type Tracker, type TrackerField, type TrackerGoal, type TrackerRecord, type TrackersApi } from './api'
import { FieldForm, RecordForm, TrackerForm, TrackerGoalForm } from './forms'
import { FIELD_TYPES, FREQUENCIES, GOAL_PERIODS, dueText, figuresOf, formatValue, goalProgress, isNumeric, searchRecords } from './shared'

const PAGE = 50
interface Loaded {
  tracker: Tracker
  fields: TrackerField[]
  records: TrackerRecord[]
  goals: TrackerGoal[]
  categories: string[]
  currency: string
  weekStartsOn: number
}
interface PartProps extends Loaded {
  api: TrackersApi
  today: string
  /** Saves something, closes its dialog and loads the page again. */
  done: (work: Promise<unknown>, close?: () => void) => Promise<void>
}

export function TrackerPage() {
  const auth = useAuth()
  const { trackerId = '' } = useParams()
  return auth.status === 'signedIn' ? <Page key={`${auth.user.id} ${trackerId}`} client={auth.client} id={trackerId} /> : null
}

function Page({ client, id }: { client: SupabaseClient; id: string }) {
  const api = useMemo(() => createTrackersApi(client), [client])
  const today = useToday()
  const navigate = useNavigate()
  const [view, setView] = useState<'records' | 'analytics' | 'goals' | 'fields'>('records')
  const remote = useRemote(
    useCallback(async (): Promise<Loaded> => {
      const missing = () => new UserError('This tracker does not exist any more.')
      if (!/^[0-9a-f-]{36}$/i.test(id)) throw missing()
      const [tracker, fields, records, goals, trackers, profile] = await Promise.all([api.tracker(id), api.fields(id), api.records(id), api.goals(id), api.trackers(), client.from('profiles').select('currency, week_starts_on').single()])
      if (!tracker) throw missing()
      const { currency, week_starts_on } = check(profile) as { currency: string; week_starts_on: number }
      return { tracker, fields, records, goals, categories: [...new Set(trackers.flatMap((item) => item.category_name ?? []))].sort(), currency, weekStartsOn: week_starts_on }
    }, [api, client, id]),
  )
  const done = async (work: Promise<unknown>, close?: () => void) => {
    await work
    close?.()
    remote.reload()
  }
  return (
    <>
      <BackLink to="/trackers">Trackers</BackLink>
      <RemoteView remote={remote}>
        {(data) => {
          const { tracker } = data
          const props = { ...data, api, today, done }
          const due = dueText(tracker, today)
          return (
            <>
              <PageHeader
                title={tracker.name}
                summary={[tracker.category_name, FREQUENCIES[tracker.frequency], due.text].filter(Boolean).join(' · ')}
                action={
                  <RowActions name={tracker.name}>
                    <ModalButton label="Edit" ariaLabel="Edit tracker" title="Edit tracker">
                      {(close) => <TrackerForm tracker={tracker} categories={data.categories} onSave={(input) => done(api.updateTracker(id, input), close)} />}
                    </ModalButton>
                    <ConfirmButton
                      className="button"
                      label={tracker.archived ? 'Restore' : 'Archive'}
                      title={tracker.archived ? 'Restore tracker' : 'Archive tracker'}
                      message={tracker.archived ? `${tracker.name} becomes active again.` : `${tracker.name} moves to the archive with all its records. You can restore it at any time.`}
                      onConfirm={() => done(api.archiveTracker(id, !tracker.archived))}
                    />
                    <ConfirmButton
                      className="button danger"
                      label="Delete"
                      ariaLabel="Delete tracker"
                      title="Delete tracker"
                      message={`${tracker.name}, its fields, goals and ${formatNumber(tracker.records)} records will be deleted. This cannot be undone. Archive it instead to keep them.`}
                      onConfirm={async () => {
                        await api.removeTracker(id)
                        await navigate('/trackers')
                      }}
                    />
                  </RowActions>
                }
              />
              {tracker.description && <p className="muted card-line">{tracker.description}</p>}
              <div className="stack">
                <Segments label="Show" options={{ records: 'Records', analytics: 'Analytics', goals: 'Goals', fields: 'Fields' }} value={view} onChange={setView} />
                {view === 'records' && <Records {...props} />}
                {view === 'analytics' && <Analytics {...props} />}
                {view === 'goals' && <Goals {...props} />}
                {view === 'fields' && <Fields {...props} />}
              </div>
            </>
          )
        }}
      </RemoteView>
    </>
  )
}

function Records({ api, tracker, fields, records, currency, today, done }: PartProps) {
  const [filters, setFilters] = useState({ search: '', from: '', to: '', oldest: false })
  const [limit, setLimit] = useState(PAGE)
  const add = useAsked('add')
  const set = (change: Partial<typeof filters>) => setFilters((current) => ({ ...current, ...change }))
  const found = searchRecords(records, fields, currency, filters)
  // An archived field is shown only where old records still use it.
  const columns = fields.filter((field) => !field.archived || records.some((record) => record.data[field.id] !== undefined))
  const exportCsv = () =>
    downloadFile(`lifeora-tracker-${today}.csv`, toCsv([['Date', ...columns.map((field) => (field.unit ? `${field.label} (${field.unit})` : field.label))], ...found.map((record) => [record.recorded_on, ...columns.map((field) => (field.type === 'checkbox' ? formatValue(field, record.data[field.id], currency) : ((record.data[field.id] ?? '') as string | number)))])]), 'text/csv')
  const usable = fields.some((field) => !field.archived)
  return (
    <>
      <div className="toolbar">
        <Filters inUse={[filters.search, filters.from, filters.to]}>
          <label>
            Search
            <input type="search" value={filters.search} onChange={(event) => set({ search: event.target.value })} placeholder="Any value" />
          </label>
          <label>
            From
            <input type="date" value={filters.from} onChange={(event) => set({ from: event.target.value })} />
          </label>
          <label>
            To
            <input type="date" value={filters.to} onChange={(event) => set({ to: event.target.value })} />
          </label>
          <label>
            Sort by
            <select value={filters.oldest ? 'oldest' : 'newest'} onChange={(event) => set({ oldest: event.target.value === 'oldest' })}>
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
            </select>
          </label>
          <button className="button" type="button" onClick={exportCsv} disabled={!found.length}>
            <Download aria-hidden="true" />
            Export CSV
          </button>
        </Filters>
        {!tracker.archived && usable && (
          <ModalButton
            className="button primary push"
            title="Add record"
            startOpen={add}
            label={
              <>
                <Plus aria-hidden="true" />
                Add record
              </>
            }
          >
            {(close) => <RecordForm fields={fields} today={today} onSave={(input) => done(api.addRecord(tracker.id, input), close)} />}
          </ModalButton>
        )}
      </div>
      {found.length ? (
        <Card title={found.length === records.length ? 'All records' : 'Matching records'} aside={<span className="muted">{formatNumber(found.length)}</span>}>
          <div className="table-scroll">
            <table className="data-table record-table">
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  {columns.map((field) => (
                    <th key={field.id} scope="col" className={isNumeric(field) ? 'number' : undefined}>
                      {field.label}
                    </th>
                  ))}
                  <th scope="col">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {found.slice(0, limit).map((record) => (
                  <tr key={record.id}>
                    <th scope="row">{formatDate(record.recorded_on)}</th>
                    {columns.map((field) => (
                      <td key={field.id} data-label={field.label} className={isNumeric(field) ? 'number' : 'long-cell'}>
                        {formatValue(field, record.data[field.id], currency)}
                      </td>
                    ))}
                    <td>
                      <RowActions name={`record of ${formatDate(record.recorded_on)}`}>
                        <ModalButton className="small-button" label="Edit" ariaLabel={`Edit record of ${formatDate(record.recorded_on)}`} title="Edit record">
                          {(close) => <RecordForm fields={fields} record={record} today={today} onSave={(input) => done(api.updateRecord(record.id, input), close)} />}
                        </ModalButton>
                        <ConfirmButton
                          className="small-button"
                          label="Delete"
                          ariaLabel={`Delete record of ${formatDate(record.recorded_on)}`}
                          title="Delete record"
                          message={`The record of ${formatDate(record.recorded_on)} will be deleted. This cannot be undone.`}
                          onConfirm={() => done(api.removeRecord(record.id))}
                        />
                      </RowActions>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {found.length > limit && (
            <button className="button spaced" type="button" onClick={() => setLimit(limit + PAGE)}>
              Show more
            </button>
          )}
        </Card>
      ) : (
        <EmptyState icon={NotebookPen} title={records.length ? 'No matching records' : 'No records yet'}>
          {records.length ? 'Change or clear the search and dates.' : usable ? 'Add the first one to start your history.' : 'Add a field first, under Fields.'}
        </EmptyState>
      )}
    </>
  )
}

const PERIODS = { week: 'Week', month: 'Month', year: 'Year' }
function Analytics({ fields, records, currency, today, weekStartsOn }: PartProps) {
  const [period, setPeriod] = useState<keyof typeof PERIODS>('month')
  const [day, setDay] = useState(today)
  const range = rangeOf(period, day, weekStartsOn)
  const inside = records.filter((record) => record.recorded_on >= range.from && record.recorded_on <= range.to)
  const shown = fields.filter((field) => isNumeric(field) || field.type === 'checkbox' || field.type === 'dropdown')
  return (
    <>
      <div className="toolbar">
        <Segments label="Period" options={PERIODS} value={period} onChange={setPeriod} />
      </div>
      <PeriodNav period={period as Period} day={day} weekStartsOn={weekStartsOn} onChange={setDay} />
      <Card title="Records">
        <Figures figures={[['In this period', inside.length], ['Days with a record', new Set(inside.map((record) => record.recorded_on)).size], ['All time', records.length]]} />
      </Card>
      {inside.length > 0 &&
        shown.map((field) => (
          <Card key={field.id} title={field.label}>
            {isNumeric(field) ? <NumberReport field={field} records={inside} currency={currency} period={period} range={range} today={today} /> : <ChoiceReport field={field} records={inside} />}
          </Card>
        ))}
      {!shown.length && <p className="muted">Add a number, currency, checkbox or dropdown field to see more here.</p>}
    </>
  )
}

function NumberReport({ field, records, currency, period, range, today }: { field: TrackerField; records: TrackerRecord[]; currency: string; period: Period; range: { from: string; to: string }; today: string }) {
  const figures = figuresOf(records, field)
  if (!figures) return <p className="muted">No values in this period.</p>
  const show = (value: number) => formatValue(field, value, currency)
  const bars = bucketsOf(period, range).map(({ key, label }) => {
    const value = figuresOf(records.filter((record) => (period === 'year' ? record.recorded_on.slice(0, 7) === key.slice(0, 7) : record.recorded_on === key)), field)?.total ?? null
    return { key, label, value, text: value === null ? 'None' : show(value) }
  })
  return (
    <>
      <Figures figures={[['Total', show(figures.total)], ['Average', show(figures.average)], ['Lowest', show(figures.low)], ['Highest', show(figures.high)]]} />
      {figures.low >= 0 && (
        <div className={period === 'month' ? 'dense-chart' : undefined}>
          <BarChart bars={bars} max={Math.max(...bars.map((bar) => bar.value ?? 0))} highlight={period === 'year' ? `${today.slice(0, 7)}-01` : today} />
        </div>
      )}
      <table className="sr-only">
        <caption>{`${field.label} over time`}</caption>
        <tbody>
          {bars.map((bar) => (
            <tr key={bar.key}>
              <th scope="row">{bar.label}</th>
              <td>{bar.text}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}

function ChoiceReport({ field, records }: { field: TrackerField; records: TrackerRecord[] }) {
  const values = records.flatMap(({ data }) => (data[field.id] === undefined ? [] : [formatValue(field, data[field.id], '')]))
  if (!values.length) return <p className="muted">No values in this period.</p>
  return [...Map.groupBy(values, (value) => value)]
    .sort((a, b) => b[1].length - a[1].length)
    .map(([name, { length }]) => {
      const percent = Math.round((length / values.length) * 100)
      return <Meter key={name} label={name} value={`${length} · ${percent}%`} percent={percent} />
    })
}

function Goals({ api, tracker, fields, goals, records, currency, today, weekStartsOn, done }: PartProps) {
  return (
    <>
      <div className="toolbar">
        <ModalButton
          className="button primary push"
          title="Add goal"
          label={
            <>
              <Plus aria-hidden="true" />
              Add goal
            </>
          }
        >
          {(close) => <TrackerGoalForm fields={fields} onSave={(input) => done(api.addGoal(tracker.id, today, input), close)} />}
        </ModalButton>
      </div>
      {goals.length ? (
        <div className="card-grid">
          {goals.map((goal) => {
            const field = fields.find((item) => item.id === goal.tracker_field_id)
            const { value, percent } = goalProgress(goal, records, today, weekStartsOn)
            const show = (amount: number) => (field ? formatValue(field, amount, currency) : `${formatNumber(amount)} ${amount === 1 ? 'record' : 'records'}`)
            return (
              <Card key={goal.id} title={goal.title}>
                <p className="muted card-line">{`${field ? `Total of ${field.label}` : 'Number of records'}, ${GOAL_PERIODS[goal.period].toLowerCase()}`}</p>
                <Meter label={percent === 100 ? 'Reached' : 'Progress'} value={`${show(value)} of ${show(goal.target)}`} percent={percent} />
                <div className="actions spaced">
                  <ModalButton className="small-button" label="Edit" ariaLabel={`Edit goal: ${goal.title}`} title="Edit goal">
                    {(close) => <TrackerGoalForm goal={goal} fields={fields} onSave={(input) => done(api.updateGoal(goal.id, input), close)} />}
                  </ModalButton>
                  <ConfirmButton className="small-button" label="Delete" ariaLabel={`Delete goal: ${goal.title}`} title="Delete goal" message={`${goal.title} will be deleted. Your records stay.`} onConfirm={() => done(api.removeGoal(goal.id))} />
                </div>
              </Card>
            )
          })}
        </div>
      ) : (
        <p className="muted">No goals yet. Set one for the number of records or the total of a number field.</p>
      )}
    </>
  )
}

function Fields({ api, tracker, fields, records, done }: PartProps) {
  const { busy, failure, run } = useAction()
  const active = fields.filter((field) => !field.archived)
  const move = (index: number, by: number) => {
    const next = [...active]
    const [field] = next.splice(index, 1)
    if (field) next.splice(index + by, 0, field)
    return run(() => done(Promise.all(next.map((item, position) => (item.position === position ? null : api.updateField(item.id, { position }))))))
  }
  const row = (field: TrackerField, index: number) => {
    const used = records.filter((record) => record.data[field.id] !== undefined).length
    return (
      <li key={field.id}>
        <div>
          <strong>{field.label}</strong>
          <span>{[FIELD_TYPES[field.type], field.unit, field.required && 'required', field.type === 'dropdown' && field.options.join(', ')].filter(Boolean).join(' · ')}</span>
        </div>
        <div className="actions">
          {!field.archived && active.length > 1 && (
            <>
              <button className="small-button" type="button" disabled={busy || index === 0} onClick={() => move(index, -1)} aria-label={`Move ${field.label} up`}>
                <ArrowUp aria-hidden="true" />
              </button>
              <button className="small-button" type="button" disabled={busy || index === active.length - 1} onClick={() => move(index, 1)} aria-label={`Move ${field.label} down`}>
                <ArrowDown aria-hidden="true" />
              </button>
            </>
          )}
          <ModalButton className="small-button" label="Edit" ariaLabel={`Edit field: ${field.label}`} title="Edit field">
            {(close) => <FieldForm field={field} onSave={({ label, required, unit, options }) => done(api.updateField(field.id, { label, required, unit, options }), close)} />}
          </ModalButton>
          {used > 0 || field.archived ? (
            <ConfirmButton
              className="small-button"
              label={field.archived ? 'Restore' : 'Archive'}
              ariaLabel={`${field.archived ? 'Restore' : 'Archive'} field: ${field.label}`}
              title={field.archived ? 'Restore field' : 'Archive field'}
              message={field.archived ? `${field.label} is asked for again.` : `${field.label} is no longer asked for. The ${used} ${used === 1 ? 'record that uses it keeps its value' : 'records that use it keep their values'}.`}
              onConfirm={() => done(api.updateField(field.id, { archived: !field.archived }))}
            />
          ) : (
            <ConfirmButton className="small-button" label="Delete" ariaLabel={`Delete field: ${field.label}`} title="Delete field" message={`${field.label} will be deleted. No record uses it.`} onConfirm={() => done(api.removeField(field.id))} />
          )}
        </div>
      </li>
    )
  }
  const archived = fields.filter((field) => field.archived)
  return (
    <>
      <div className="toolbar">
        <ModalButton
          className="button primary push"
          title="Add field"
          label={
            <>
              <Plus aria-hidden="true" />
              Add field
            </>
          }
        >
          {(close) => <FieldForm onSave={(input) => done(api.addField(tracker.id, input, fields.length), close)} />}
        </ModalButton>
      </div>
      <Failure>{failure}</Failure>
      <Card title="Fields">{active.length ? <ul className="records">{active.map(row)}</ul> : <p className="muted">No active fields.</p>}</Card>
      {archived.length > 0 && (
        <Card title="Archived fields">
          <ul className="records">{archived.map(row)}</ul>
        </Card>
      )}
      <p className="muted">
        A field keeps its type, so old records stay readable. Backups in <Link to="/settings/backup">Backup and restore</Link> include trackers.
      </p>
    </>
  )
}
