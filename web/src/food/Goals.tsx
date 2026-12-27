import { useCallback, useState } from 'react'
import { Field, Form } from '../components/form'
import { RemoteView } from '../components/RemoteView'
import { Card } from '../components/ui'
import { addDays } from '../lib/format'
import { numberIn } from '../lib/numbers'
import { attempt, useRemote } from '../lib/useRemote'
import { useToday } from '../lib/useToday'
import { useFood } from './FoodLayout'
import { TargetMeter } from './food-ui'
import { TARGETS, TARGET_KEYS, averageOf, count, formatValue } from './shared'

const TARGET = { max: 20_000, decimals: 0 }

export function FoodGoals() {
  const { api, data, refresh } = useFood()
  const today = useToday()
  const [saved, setSaved] = useState(false)
  const from = addDays(today, -7)
  const remote = useRemote(useCallback(() => api.days(from, today), [api, from, today]))
  const set = TARGET_KEYS.flatMap((key) => (data.targets[key] ? [[key, data.targets[key]] as const] : []))
  return (
    <div className="columns">
      <Card title="Daily targets">
        <p className="muted card-line">Your own numbers. LIFEORA does not suggest any. Leave a field empty for no target.</p>
        <Form
          submitLabel="Save targets"
          validate={(v) => Object.fromEntries(TARGET_KEYS.map((key) => [key, numberIn(v[key] ?? '', TARGET) === undefined ? 'Enter a whole number up to 20,000.' : undefined]))}
          onSubmit={(v) =>
            attempt(async () => {
              setSaved(false)
              await api.saveTargets(Object.fromEntries(TARGET_KEYS.map((key) => [key, numberIn(v[key] ?? '', TARGET)])))
              setSaved(true)
              refresh()
            })
          }
        >
          {(errors) => TARGET_KEYS.map((key) => <Field key={key} label={`${TARGETS[key].label} (${TARGETS[key].unit})`} name={key} inputMode="numeric" autoComplete="off" maxLength={6} defaultValue={data.targets[key]} error={errors[key]} />)}
        </Form>
        {saved && (
          <p className="spaced" role="status">
            Targets saved.
          </p>
        )}
      </Card>
      <RemoteView remote={remote}>
        {(days) => {
          const now = days.find((row) => row.day === today)
          const earlier = days.filter((row) => row.day < today)
          return (
            <div className="stack">
              <Card title="Today">{set.length ? set.map(([key, target]) => <TargetMeter key={key} name={key} value={now?.[key] ?? null} target={target} />) : <p className="muted">Enter a target to follow it here.</p>}</Card>
              {set.length > 0 && (
                <Card title="The 7 days before today">
                  <ul className="records">
                    {set.map(([key, target]) => {
                      const known = earlier.flatMap((row) => row[key] ?? [])
                      return (
                        <li key={key}>
                          <div>
                            <strong>{TARGETS[key].label}</strong>
                            <span>{known.length ? `Average ${formatValue(key, averageOf(earlier, key))}. At or above the target on ${known.filter((value) => value >= target).length} of ${count(known.length, 'recorded day')}.` : 'Not recorded'}</span>
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                </Card>
              )}
            </div>
          )
        }}
      </RemoteView>
    </div>
  )
}
