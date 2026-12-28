import type { SupabaseClient } from '@supabase/supabase-js'
import { useState } from 'react'
import { useAuth } from '../auth/context'
import { Field, Form, Select } from '../components/form'
import { ConfirmButton } from '../components/Modal'
import { Card, PageHeader } from '../components/ui'
import { MONEY_ERROR, money } from '../lib/amounts'
import { dateKey, formatDate, formatMinutes } from '../lib/format'
import { readStorage, writeStorage } from '../lib/storage'
import { OfflineCard } from '../offline/OfflineCard'
import { useOffline } from '../offline/offline'
import { attempt } from '../lib/useRemote'
import { removeWaiting, sendWaiting, type Waiting, type WaitingTable } from '../lib/waiting'
import { createMoneyApi } from '../money/api'
import { CurrencySelect } from '../money/forms'
import { createStudyApi } from '../study/api'
import { createTasksApi } from '../tasks/api'
import { useOnline, useWaiting } from './useWaiting'

const KINDS: Record<WaitingTable, string> = {
  tasks: 'Task',
  study_plans: 'Study plan',
  study_sessions: 'Study time',
  assignments: 'Assignment',
  transactions: 'Money entry',
  meals: 'Meal',
  water_logs: 'Water',
  tracker_records: 'Tracker entry',
}

/** One line about an entry, from what was typed. */
function describe({ table, rows }: Waiting) {
  const row: Record<string, unknown> = rows[0] ?? {}
  const words = (value: unknown) => (typeof value === 'string' && value ? value : undefined)
  const amount = { transactions: `${String(row.currency ?? '')} ${String(row.amount)}`, water_logs: `${String(row.amount_ml)} ml`, study_sessions: formatMinutes(Number(row.minutes)) }[table as string]
  const day = words(row.due_on) ?? words(row.planned_on) ?? words(row.studied_on) ?? words(row.occurred_on) ?? words(row.eaten_on) ?? words(row.drunk_on) ?? words(row.recorded_on)
  const name = words(row.title) ?? words(row.name) ?? amount
  return { title: `${KINDS[table]}${name ? `: ${name}` : ''}`, detail: [day && formatDate(day), rows.length > 1 && `${rows.length} entries`, table === 'transactions' && words(row.notes)].filter(Boolean).join(', ') }
}

const ADD = { task: 'Task', plan: 'Study plan', session: 'Study time', expense: 'Expense', income: 'Income' }
type Kind = keyof typeof ADD
const currentCurrency = 'lifeora-waiting-currency'

export function WaitingPage() {
  const auth = useAuth()
  return auth.status === 'signedIn' ? <Page key={auth.user.id} client={auth.client} userId={auth.user.id} /> : null
}

function Page({ client, userId }: { client: SupabaseClient; userId: string }) {
  const waiting = useWaiting()
  const online = useOnline()
  const { copiedAt } = useOffline()
  const [state, setState] = useState('')
  const send = async () => {
    setState('Sending')
    const arrived = await sendWaiting(client, userId)
    setState(arrived ? `${arrived === 1 ? '1 entry is' : `${arrived} entries are`} in your account now.` : 'The server could not be reached, or it did not accept the entries. They are still here.')
  }
  return (
    <>
      <PageHeader title="Without a connection" summary="What you do now goes to your account when the connection is back." />
      <div className="settings">
        <OfflineCard />
        {(waiting.length > 0 || !copiedAt) && (
          <Card title="Waiting on this device">
            {waiting.length === 0 ? (
              <p className="muted">Nothing is waiting. Every entry is in your account.</p>
            ) : (
              <>
                <ul className="records">
                  {waiting.map((item) => {
                    const { title, detail } = describe(item)
                    return (
                      <li key={item.id}>
                        <div>
                          <strong>{title}</strong>
                          <span>{detail}</span>
                          {item.problem && <span className="error">{item.problem}</span>}
                        </div>
                        <ConfirmButton
                          label="Remove"
                          ariaLabel={`Remove ${title}`}
                          title="Remove this entry"
                          message="It is not in your account yet, so it will be gone."
                          className="button"
                          onConfirm={() => Promise.resolve(removeWaiting(userId, item.id))}
                        />
                      </li>
                    )
                  })}
                </ul>
                <button className="button spaced" type="button" onClick={() => void send()} disabled={state === 'Sending' || !online}>
                  Send now
                </button>
                <p className="muted">They are stored on this device without encryption and also stay after signing out, until you sign in again or remove them.</p>
              </>
            )}
            {state && <p role="status">{state}</p>}
          </Card>
        )}
        <Card title="Add an entry">
          <AddForm client={client} userId={userId} />
        </Card>
      </div>
    </>
  )
}

/** Asks only for what can be typed without lists from the server. Details can be added later. */
function AddForm({ client, userId }: { client: SupabaseClient; userId: string }) {
  const copied = useOffline().copiedAt !== undefined
  const [kind, setKind] = useState<Kind>('task')
  const [round, setRound] = useState(0)
  const [saved, setSaved] = useState('')
  const today = dateKey(new Date())
  const isMoney = kind === 'expense' || kind === 'income'
  const timed = kind === 'plan' || kind === 'session'
  const titled = kind === 'task' || kind === 'plan'
  const save = async (v: Record<string, string>) => {
    const day = v.day ?? ''
    const text = v.text?.trim() ?? ''
    const minutes = Number(v.minutes)
    if (kind === 'task') await createTasksApi(client, userId).addTask({ title: text, notes: '', project_id: null, category: null, tags: [], priority: 'normal', status: 'todo', start_on: null, due_on: day || null, completed_on: null })
    else if (kind === 'plan')
      await createStudyApi(client).addPlans([{ title: text, subject_id: null, chapter_id: null, exam_id: null, planned_on: day, starts_at: null, ends_at: null, minutes, priority: 'medium', notes: '', series_id: null }])
    else if (kind === 'session') await createStudyApi(client).saveSession({ subject_id: null, chapter_id: null, plan_id: null, studied_on: day, started_at: null, minutes, break_minutes: 0, notes: text }, [])
    else {
      const currency = v.currency ?? 'BDT'
      writeStorage(currentCurrency, currency)
      await createMoneyApi(client).addEntry({ type: kind, category_id: null, amount: money(v.amount) ?? 0, currency, occurred_on: day, payment_method: null, notes: text })
    }
    setSaved(`${ADD[kind]} saved.`)
    setRound(round + 1)
  }
  return (
    <>
      <Select
        label="What"
        value={kind}
        onChange={(event) => {
          setKind(event.target.value as Kind)
          setSaved('')
        }}
      >
        {Object.entries(ADD).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </Select>
      <div className="spaced">
        <Form
          key={`${kind}${round}`}
          submitLabel="Save"
          validate={(v) => ({
            text: titled && !v.text?.trim() ? 'Enter a title.' : undefined,
            amount: isMoney && !money(v.amount) ? MONEY_ERROR : undefined,
            minutes: timed && !(Number.isInteger(Number(v.minutes)) && Number(v.minutes) >= 1 && Number(v.minutes) <= 1440) ? 'Enter whole minutes, from 1 to 1440.' : undefined,
            day: kind !== 'task' && !v.day ? 'Choose the date.' : undefined,
          })}
          onSubmit={(v) => attempt(() => save(v))}
        >
          {(errors) => (
            <>
              {isMoney && (
                <div className="field-row">
                  <Field label="Amount" name="amount" inputMode="decimal" autoComplete="off" error={errors.amount} />
                  <CurrencySelect value={readStorage(currentCurrency) ?? 'BDT'} />
                </div>
              )}
              <Field label={titled ? 'Title' : 'Note'} name="text" maxLength={200} error={errors.text} />
              {timed && <Field label="Minutes" name="minutes" inputMode="numeric" error={errors.minutes} />}
              <Field label={kind === 'task' ? 'Due date' : 'Date'} name="day" type="date" defaultValue={kind === 'task' ? '' : today} error={errors.day} />
            </>
          )}
        </Form>
      </div>
      {saved && <p role="status">{saved}</p>}
      {!copied && <p className="muted">Subjects, categories and other details can be added later, when you are connected.</p>}
    </>
  )
}
