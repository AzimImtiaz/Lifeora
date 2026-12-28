import type { SupabaseClient } from '@supabase/supabase-js'
import { useState } from 'react'
import { Link } from 'react-router'
import { Field } from '../components/form'
import { Card, Failure } from '../components/ui'
import { useAction } from '../lib/useAction'
import { addPlans, addTasks, type Proposed } from './proposal'

const count = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`

/** Shows what the AI suggests. Everything can be changed or left out before it is saved. */
export function ProposalCard({ client, userId, proposed, onClose }: { client: SupabaseClient; userId: string; proposed: Proposed[]; onClose: () => void }) {
  const [items, setItems] = useState(proposed)
  const [added, setAdded] = useState({ task: 0, plan: 0 })
  const { busy, failure, run } = useAction()
  const change = (index: number, part: Partial<Proposed>) => setItems(items.map((item, at) => (at === index ? { ...item, ...part } : item)))
  const chosen = items.filter((item) => item.wanted)
  const wrong = (item: Proposed) => !item.title.trim() || (item.kind === 'plan' && (!item.day || !Number.isInteger(item.minutes) || item.minutes < 1 || item.minutes > 1440))
  const invalid = chosen.some(wrong)

  const add = () =>
    run(async () => {
      const ready = chosen.map((item) => ({ ...item, title: item.title.trim() }))
      // One kind after the other. What is saved leaves the list, so that trying again never adds it twice.
      for (const kind of ['task', 'plan'] as const) {
        const part = ready.filter((item) => item.kind === kind)
        if (!part.length) continue
        await (kind === 'task' ? addTasks(client, userId, part) : addPlans(client, part))
        setAdded((now) => ({ ...now, [kind]: now[kind] + part.length }))
        setItems((now) => now.filter((item) => !(item.wanted && item.kind === kind)))
      }
    })

  const total = added.task + added.plan
  return (
    <Card title={items.length || total ? 'Check before you add' : 'Nothing to add'} className="proposal">
      {!items.length && !total && <p>The AI found nothing to do in this chat. Ask it for a plan first, such as "Plan my study for tomorrow".</p>}
      {items.length > 0 && <p className="muted">Nothing is saved yet. Change what is wrong and untick what you do not want.</p>}
      <ul>
        {items.map((item, index) => {
          const name = `${item.kind === 'task' ? 'Task' : 'Study plan'} ${index + 1}`
          return (
            <li key={index} role="group" aria-label={name}>
              <label className="check-line">
                <input type="checkbox" checked={item.wanted} disabled={busy} onChange={(event) => change(index, { wanted: event.target.checked })} />
                {item.kind === 'task' ? 'Task' : 'Study plan'}
                {item.subject && <span className="muted">{item.subject}</span>}
              </label>
              {item.wanted && (
                <>
                  <Field label="Title" value={item.title} maxLength={200} disabled={busy} error={item.title.trim() ? undefined : 'Enter a title.'} onChange={(event) => change(index, { title: event.target.value })} />
                  <div className="field-row">
                    <Field
                      label={item.kind === 'task' ? 'Due date' : 'Date'}
                      type="date"
                      value={item.day}
                      disabled={busy}
                      error={item.kind === 'plan' && !item.day ? 'Choose the date.' : undefined}
                      onChange={(event) => change(index, { day: event.target.value })}
                    />
                    {item.kind === 'plan' && (
                      <>
                        <Field label="Starts at" type="time" value={item.time} disabled={busy} onChange={(event) => change(index, { time: event.target.value })} />
                        <Field
                          label="Minutes"
                          inputMode="numeric"
                          value={item.minutes || ''}
                          disabled={busy}
                          error={wrong(item) && item.title.trim() && item.day ? 'From 1 to 1440.' : undefined}
                          onChange={(event) => change(index, { minutes: Number(event.target.value.replace(/\D/g, '')) })}
                        />
                      </>
                    )}
                  </div>
                </>
              )}
            </li>
          )
        })}
      </ul>
      {total > 0 && (
        <p role="status">
          Added {[added.task && count(added.task, 'task'), added.plan && count(added.plan, 'study plan')].filter(Boolean).join(' and ')}. {added.task > 0 && <Link to="/tasks">View tasks</Link>}{' '}
          {added.plan > 0 && <Link to="/study/planner">View planner</Link>}
        </p>
      )}
      <Failure>{failure}</Failure>
      <div className="actions">
        {items.length > 0 && (
          <button className="button primary" type="button" disabled={busy || !chosen.length || invalid} onClick={() => void add()}>
            {busy ? 'Please wait' : `Add ${count(chosen.length, 'entry').replace('entrys', 'entries')}`}
          </button>
        )}
        <button className="button" type="button" disabled={busy} onClick={onClose}>
          {total || !items.length ? 'Close' : 'Do not add'}
        </button>
      </div>
    </Card>
  )
}
