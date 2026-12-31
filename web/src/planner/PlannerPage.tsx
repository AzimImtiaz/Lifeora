import type { SupabaseClient } from '@supabase/supabase-js'
import { Check, Pencil, Plus, Trash2 } from 'lucide-react'
import { useCallback, useMemo } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useAuth } from '../auth/context'
import { FoldCard, RowActions } from '../components/Phone'
import { Field, Form } from '../components/form'
import { ConfirmButton, ModalButton } from '../components/Modal'
import { PeriodNav } from '../components/PeriodNav'
import { RemoteView } from '../components/RemoteView'
import { Segments } from '../components/Tabs'
import { Card, Failure, PageHeader } from '../components/ui'
import { formatDate, isDateKey } from '../lib/format'
import { daysBetween, rangeOf } from '../lib/period'
import { useAction } from '../lib/useAction'
import { attempt, useRemote } from '../lib/useRemote'
import { useToday } from '../lib/useToday'
import { announceTaskChange } from '../tasks/reminders'
import { createPlannerApi, type PlannerApi } from './api'
import { datedIn, goalsOf, PARTS, partsOf, partTitle, summaryOf, VIEWS, type Dated, type PlannerGoal, type Range, type View } from './shared'

export function PlannerPage() {
  const auth = useAuth()
  return auth.status === 'signedIn' ? <Planner key={auth.user.id} client={auth.client} userId={auth.user.id} /> : null
}

function Planner({ client, userId }: { client: SupabaseClient; userId: string }) {
  const api = useMemo(() => createPlannerApi(client, userId), [client, userId])
  const settings = useRemote(useCallback(() => api.weekStartsOn(), [api]))
  return (
    <>
      <PageHeader title="Planner" summary="Goals and dates for a week, a month, a quarter or a year." />
      <RemoteView remote={settings}>{(weekStartsOn) => <Period api={api} weekStartsOn={weekStartsOn} />}</RemoteView>
    </>
  )
}

function Period({ api, weekStartsOn }: { api: PlannerApi; weekStartsOn: number }) {
  const today = useToday()
  const [params, setParams] = useSearchParams()
  const asked = params.get('view') ?? ''
  const view = (Object.hasOwn(VIEWS, asked) ? asked : 'week') as View
  const dayParam = params.get('day')
  const day = isDateKey(dayParam) ? dayParam : today
  const go = (next: { view?: View; day?: string }) => setParams({ view: next.view ?? view, day: next.day ?? day }, { replace: true })
  const range = rangeOf(view, day, weekStartsOn)
  const parts = partsOf(view, day, weekStartsOn)
  const before = rangeOf(view, day, weekStartsOn, -1)
  // The weeks of a month reach into the months beside it.
  const from = parts[0]?.from ?? range.from
  const to = parts.at(-1)?.to ?? range.to
  const remote = useRemote(
    useCallback(async () => {
      const [goals, items] = await Promise.all([api.goals(before.from < from ? before.from : from, to), api.dated(from, to, view === 'week')])
      return { goals, items }
    }, [api, before.from, from, to, view]),
  )
  const isNow = today >= range.from && today <= range.to
  const part = PARTS[view]
  return (
    <div className="stack">
      <div className="toolbar">
        <Segments label="Plan for a" options={VIEWS} value={view} onChange={(next) => go({ view: next })} />
      </div>
      <PeriodNav period={view} day={day} weekStartsOn={weekStartsOn} onChange={(next) => go({ day: next })} />
      <RemoteView remote={remote}>
        {({ goals, items }) => (
          <>
            <Goals api={api} view={view} range={range} goals={goalsOf(goals, view, range)} left={isNow ? goalsOf(goals, view, before).filter((goal) => !goal.done) : []} refresh={remote.reload} />
            {part && (
              <Card title={`${VIEWS[part]}s`}>
                <ul className="records">
                  {parts.map((one) => (
                    <li key={one.from}>
                      <div>
                        <strong>
                          <Link className="plain-link" to={`/planner?view=${part}&day=${one.from}`}>
                            {partTitle(part, one)}
                          </Link>
                        </strong>
                        <span>{summaryOf(goalsOf(goals, part, one), datedIn(items, one))}</span>
                      </div>
                      {today >= one.from && today <= one.to && <span className="tag">Now</span>}
                    </li>
                  ))}
                </ul>
              </Card>
            )}
            {view === 'week' ? <Days api={api} range={range} items={items} today={today} refresh={remote.reload} /> : <Dates items={datedIn(items, range)} short={view !== 'month'} />}
          </>
        )}
      </RemoteView>
    </div>
  )
}

function Goals({ api, view, range, goals, left, refresh }: { api: PlannerApi; view: View; range: Range; goals: PlannerGoal[]; left: PlannerGoal[]; refresh: () => void }) {
  const { busy, failure, run } = useAction()
  const change = (work: () => Promise<void>) => run(async () => work().then(refresh))
  const done = goals.filter((goal) => goal.done).length
  return (
    <Card
      title="Goals"
      aside={
        <ModalButton
          className="button primary"
          title={`Goal for this ${view}`}
          label={
            <>
              <Plus aria-hidden="true" />
              Add goal
            </>
          }
        >
          {(close) => (
            <GoalForm
              onSave={async (title) => {
                await api.addGoal(view, title, range)
                close()
                refresh()
              }}
            />
          )}
        </ModalButton>
      }
    >
      <Failure>{failure}</Failure>
      {left.length > 0 && (
        <p className="notice card-line">
          {`${left.length} ${left.length === 1 ? 'goal' : 'goals'} of last ${view} ${left.length === 1 ? 'is' : 'are'} not finished. `}
          <button
            className="button"
            type="button"
            disabled={busy}
            onClick={() =>
              change(() =>
                api.moveGoals(
                  left.map((goal) => goal.id),
                  range,
                ),
              )
            }
          >
            {`Move to this ${view}`}
          </button>
        </p>
      )}
      {goals.length ? (
        <>
          <p className="muted card-line">{`${done} of ${goals.length} done`}</p>
          <ul className="records">
            {goals.map((goal) => (
              <li key={goal.id} className={goal.done ? 'finished' : undefined}>
                <button className="check" type="button" disabled={busy} aria-pressed={goal.done} aria-label={`Done: ${goal.title}`} onClick={() => change(() => api.finishGoal(goal.id, !goal.done))}>
                  <Check aria-hidden="true" />
                </button>
                <div>
                  <strong>{goal.title}</strong>
                </div>
                <RowActions name={goal.title}>
                  <ModalButton className="icon-button" title="Edit goal" ariaLabel={`Edit goal: ${goal.title}`} label={<Pencil aria-hidden="true" />}>
                    {(close) => (
                      <GoalForm
                        title={goal.title}
                        onSave={async (title) => {
                          await api.renameGoal(goal.id, title)
                          close()
                          refresh()
                        }}
                      />
                    )}
                  </ModalButton>
                  <ConfirmButton
                    className="icon-button"
                    title="Delete goal"
                    ariaLabel={`Delete goal: ${goal.title}`}
                    label={<Trash2 aria-hidden="true" />}
                    message={`${goal.title} will be deleted. This cannot be undone.`}
                    onConfirm={async () => {
                      await api.removeGoal(goal.id)
                      refresh()
                    }}
                  />
                </RowActions>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="muted">{`No goals for this ${view} yet. Two or three are enough.`}</p>
      )}
    </Card>
  )
}

function GoalForm({ title, onSave }: { title?: string; onSave: (title: string) => Promise<void> }) {
  return (
    <Form submitLabel="Save goal" validate={(v) => ({ title: v.title?.trim() ? undefined : 'Enter a goal.' })} onSubmit={(v) => attempt(() => onSave(v.title?.trim() ?? ''))}>
      {(errors) => <Field label="Goal" name="title" maxLength={200} defaultValue={title} error={errors.title} />}
    </Form>
  )
}

function Days({ api, range, items, today, refresh }: { api: PlannerApi; range: Range; items: Dated[]; today: string; refresh: () => void }) {
  const { busy, failure, run } = useAction()
  const changed = () => {
    announceTaskChange()
    refresh()
  }
  return (
    <>
      <Failure>{failure}</Failure>
      <div className="planner-days">
        {daysBetween(range.from, range.to).map((day) => {
          const name = formatDate(day, { weekday: 'long', day: 'numeric', month: 'long' })
          const own = items.filter((item) => item.day === day)
          return (
            <FoldCard
              key={day}
              when={day < today && range.to >= today}
              hint={own.length ? `${own.filter((item) => item.done).length} of ${own.length} done` : 'Nothing planned'}
              title={name}
              className={day === today ? 'current' : ''}
              aside={
                <ModalButton className="icon-button" title="Add task" ariaLabel={`Add task on ${name}`} label={<Plus aria-hidden="true" />}>
                  {(close) => (
                    <Form
                      submitLabel="Save task"
                      validate={(v) => ({ title: v.title?.trim() ? undefined : 'Enter a title.', due_on: v.due_on ? undefined : 'Choose a day.' })}
                      onSubmit={(v) =>
                        attempt(async () => {
                          await api.addTask(v.title?.trim() ?? '', v.due_on ?? day)
                          close()
                          changed()
                        })
                      }
                    >
                      {(errors) => (
                        <>
                          <Field label="Title" name="title" maxLength={200} error={errors.title} />
                          <Field label="Day" name="due_on" type="date" defaultValue={day} error={errors.due_on} />
                        </>
                      )}
                    </Form>
                  )}
                </ModalButton>
              }
            >
              {own.length ? (
                <ul className="records">
                  {own.map((item) => (
                    <Line key={`${item.kind} ${item.id}`} item={item} busy={busy} onTick={() => run(() => api.finishTask(item.id, item.done ? null : today).then(changed))} />
                  ))}
                </ul>
              ) : (
                <p className="muted">Nothing planned</p>
              )}
            </FoldCard>
          )
        })}
      </div>
    </>
  )
}

/** What is still open in a longer period. A quarter and a year show the big dates only. */
function Dates({ items, short }: { items: Dated[]; short: boolean }) {
  const all = short ? items.filter((item) => ['exam', 'assignment', 'project'].includes(item.kind)) : items
  const shown = all.filter((item) => !item.done)
  const finished = all.length - shown.length
  return (
    <Card title={short ? 'Important dates' : 'Dates'}>
      {finished > 0 && <p className="muted card-line">{`${finished} already done`}</p>}
      {shown.length ? (
        <ul className="records">
          {shown.map((item) => (
            <Line key={`${item.kind} ${item.id}`} item={item} dated />
          ))}
        </ul>
      ) : finished ? null : (
        <p className="muted">{short ? 'Exams, assignments and project deadlines appear here.' : 'Tasks, exams, deadlines and payments with a date appear here.'}</p>
      )}
    </Card>
  )
}

function Line({ item, dated = false, busy, onTick }: { item: Dated; dated?: boolean; busy?: boolean; onTick?: () => void }) {
  return (
    <li className={item.done ? 'finished' : undefined}>
      {onTick && item.kind === 'task' && (
        <button className="check" type="button" disabled={busy} aria-pressed={item.done} aria-label={`Done: ${item.title}`} onClick={onTick}>
          <Check aria-hidden="true" />
        </button>
      )}
      <div>
        <strong>
          <Link className="plain-link" to={item.to}>
            {item.title}
          </Link>
        </strong>
        <span>{item.done && !(onTick && item.kind === 'task') ? `${item.detail}, done` : item.detail}</span>
      </div>
      {dated ? <time dateTime={item.day}>{formatDate(item.day, { weekday: 'short', day: 'numeric', month: 'short' })}</time> : item.time && <time>{item.time}</time>}
    </li>
  )
}
