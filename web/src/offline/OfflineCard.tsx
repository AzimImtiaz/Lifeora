import { useState } from 'react'
import { ConfirmButton } from '../components/Modal'
import { Card, Failure } from '../components/ui'
import { formatDate } from '../lib/format'
import { attempt } from '../lib/useRemote'
import { isNative } from '../native'
import type { Row } from './engine'
import type { Problem } from './kept'
import { useOffline, type Offline } from './offline'

const NAMES: Record<string, string> = {
  study_topics: 'Topic',
  study_plans: 'Study plan',
  study_sessions: 'Study time',
  class_schedules: 'Class time',
  tuition_dues: 'Tuition fee',
  tuition_payments: 'Tuition payment',
  money_categories: 'Money category',
  subscriptions: 'Recurring payment',
  transactions: 'Money entry',
  savings_goals: 'Savings goal',
  money_counts: 'Counted money',
  money_transfers: 'Moved money',
  savings_entries: 'Savings entry',
  debts: 'Loan',
  debt_payments: 'Loan payment',
  workout_sets: 'Workout set',
  workout_plan_exercises: 'Exercise in a plan',
  body_measurements: 'Measurements',
  progress_photos: 'Progress photo',
  water_logs: 'Water',
  project_milestones: 'Milestone',
  subtasks: 'Checklist item',
  task_attachments: 'File of a task',
  tracker_records: 'Tracker entry',
  goal_progress: 'Goal progress',
  profiles: 'Settings',
  attendance: 'Attendance',
  tasbih_counts: 'Tasbih',
  amal: 'Daily amal',
  amal_logs: 'Tick of daily amal',
  quran_readings: 'Quran reading',
  fasts: 'Fast',
  prayer_amal: 'Amal after prayer',
}
const words = (text: string) => {
  const spaced = text.replaceAll('_', ' ').trim()
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}
const nameOf = (table: string) => NAMES[table] ?? words(table.replace(/ies$/, 'y').replace(/s$/, ''))
const DAY = /^\d{4}-\d{2}-\d{2}$/
const valueOf = (value: unknown) => {
  if (value === null || value === undefined || value === '') return 'empty'
  if (typeof value === 'boolean') return value ? 'yes' : 'no'
  if (typeof value === 'string') return DAY.test(value) ? formatDate(value) : value
  return typeof value === 'object' ? 'other details' : JSON.stringify(value)
}
/** Links to other entries are numbers that say nothing to a person. */
const lines = (values: Row, all = false) =>
  Object.entries(values)
    .filter(([column, value]) => !/(^|_)id$|^created_at$|^updated_at$|^path$|^position$|^category_type$/.test(column) && (all || (value !== null && value !== '' && !(Array.isArray(value) && !value.length))))
    .map(([column, value]) => `${words(column.replace(/_on$/, ' on').replace(/_at$/, ' at'))}: ${valueOf(value)}`)
const titleOf = ({ table, row, theirs }: Problem) => {
  const name = [row.title, row.name, theirs.title, theirs.name, row.amount && `${String(row.currency ?? '')} ${String(row.amount)}`].find((one) => typeof one === 'string' && one.trim())
  return `${nameOf(table)}${name ? `: ${String(name)}` : ''}`
}

const CHOICES: Record<Problem['kind'], { mine: string; theirs: string }> = {
  changed: { mine: 'Use mine', theirs: 'Keep the account’s' },
  gone: { mine: 'Add it again', theirs: 'Leave it deleted' },
  removed: { mine: 'Delete it', theirs: 'Keep it' },
  refused: { mine: 'Try again', theirs: 'Give up my change' },
}

function Question({ problem, offline }: { problem: Problem; offline: Offline }) {
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string>()
  const title = titleOf(problem)
  const { mine, theirs } = CHOICES[problem.kind]
  const settle = async (choice: 'mine' | 'theirs') => {
    setBusy(true)
    setFailure(await attempt(() => offline.settle(problem, choice)))
    setBusy(false)
  }
  const here = lines(problem.mine, problem.kind === 'changed')
  const there = lines(problem.theirs, true)
  return (
    <li className="offline-question">
      <strong>{title}</strong>
      <p>{problem.message}</p>
      {here.length > 0 && <p>On this device: {here.join(', ')}</p>}
      {there.length > 0 && <p>In the account: {there.join(', ')}</p>}
      <Failure>{failure}</Failure>
      <div className="actions">
        <button className="button" type="button" disabled={busy} onClick={() => void settle('mine')} aria-label={`${mine}, ${title}`}>
          {mine}
        </button>
        <button className="button" type="button" disabled={busy} onClick={() => void settle('theirs')} aria-label={`${theirs}, ${title}`}>
          {theirs}
        </button>
      </div>
    </li>
  )
}

const moment = (at: number) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(at)

/** Turns the copy on this device on and off, and shows where it stands. */
export function OfflineCard() {
  const { offline, wanted, copiedAt, copying, local, sending, steps, problems, failure } = useOffline()
  const [note, setNote] = useState('')
  if (!offline) return null
  const waits = steps === 1 ? '1 change waits' : `${steps} changes wait`
  return (
    <>
      {problems.length > 0 && (
        <Card title="You decide">
          <p>These could not be saved by themselves. Nothing was overwritten.</p>
          <ul className="records">
            {problems.map((problem) => (
              <Question key={problem.id} problem={problem} offline={offline} />
            ))}
          </ul>
        </Card>
      )}
      <Card title="The whole app without a connection">
        {!wanted && !isNative() ? (
          <p>The Android app can keep an encrypted copy of your account, so that every page works without a connection. A website cannot be opened without one.</p>
        ) : !wanted ? (
          <>
            <p>Keep a copy of your account on this device. Then every page works without a connection, and you can add, change and delete entries and pictures.</p>
            <p className="muted">The copy is encrypted and is removed when you sign out. Do not turn this on if other people use this device.</p>
            <button className="button primary spaced" type="button" onClick={() => void offline.turnOn()}>
              Turn on
            </button>
          </>
        ) : (
          <>
            <p role="status">
              {copying && !copiedAt
                ? 'Making the first copy. Stay connected.'
                : local
                  ? 'You are using the copy on this device.'
                  : copiedAt
                    ? 'Ready. Every page also works without a connection.'
                    : 'There is no copy yet. It is made as soon as you are connected.'}
              {steps > 0 && ` ${waits} here for a connection.`}
            </p>
            {copiedAt !== undefined && <p className="muted">Last full copy: {moment(copiedAt)}. The AI Assistant, signing in, restoring a backup and deleting all data still need a connection.</p>}
            <Failure>{failure}</Failure>
            <div className="actions spaced">
              {local || steps > 0 ? (
                <button
                  className="button"
                  type="button"
                  disabled={sending}
                  onClick={() => void offline.comeBack().then((back) => setNote(back ? 'Everything is in your account.' : 'The server could not be reached. Your changes are still here.'))}
                >
                  {sending ? 'Sending' : 'Connect now'}
                </button>
              ) : (
                <button className="button" type="button" disabled={copying} onClick={() => void offline.copy()}>
                  {copying ? 'Copying' : 'Copy now'}
                </button>
              )}
              <ConfirmButton
                label="Turn off"
                title="Remove the copy from this device?"
                message="Pages need a connection again. Your account keeps everything."
                className="button"
                onConfirm={async () => setNote((await offline.turnOff()) ? '' : 'Connect first, so that every change reaches your account, and decide the open questions. Then turn this off.')}
              />
            </div>
          </>
        )}
        {note && <p role="status">{note}</p>}
      </Card>
    </>
  )
}
