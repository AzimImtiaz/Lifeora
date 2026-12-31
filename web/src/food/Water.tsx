import { useCallback, useState } from 'react'
import { RowActions } from '../components/Phone'
import { BarChart } from '../components/BarChart'
import { Field, Form } from '../components/form'
import { ConfirmButton, ModalButton } from '../components/Modal'
import { PeriodNav } from '../components/PeriodNav'
import { RemoteView } from '../components/RemoteView'
import { Card, HiddenTable } from '../components/ui'
import { addDays, formatDate } from '../lib/format'
import { daysBetween } from '../lib/period'
import { attempt, useRemote } from '../lib/useRemote'
import { useToday } from '../lib/useToday'
import { useFood } from './FoodLayout'
import { TargetMeter, WaterButtons } from './food-ui'
import { WaterForm } from './forms'
import { averageOf, formatValue, formatWater, readSizes } from './shared'

const DAYS = 14

export function Water() {
  const { api, data, refresh } = useFood()
  const today = useToday()
  const [day, setDay] = useState(today)
  const from = addDays(day, 1 - DAYS)
  const remote = useRemote(
    useCallback(async () => {
      const [logs, days] = await Promise.all([api.water(day, day), api.days(from, day)])
      return { logs, days }
    }, [api, day, from]),
  )
  return (
    <div className="stack">
      <PeriodNav period="day" day={day} weekStartsOn={data.weekStartsOn} onChange={(next) => setDay(next > today ? today : next)} />
      <RemoteView remote={remote}>
        {({ logs, days }) => {
          const amounts = daysBetween(from, day).map((date) => ({ date, ml: days.find((row) => row.day === date)?.water_ml ?? 0 }))
          const total = amounts.at(-1)?.ml ?? 0
          return (
            <>
              <div className="columns">
                <Card title="Water this day">
                  {data.targets.water_ml ? <TargetMeter name="water_ml" value={total} target={data.targets.water_ml} /> : <p className="big-value">{formatWater(total)}</p>}
                  <div className="spaced">
                    <WaterButtons day={day} onAdded={remote.reload}>
                      <ModalButton className="small-button" label="Change sizes" title="Serving sizes">
                        {(close) => (
                          <Form
                            submitLabel="Save sizes"
                            validate={(v) => ({ sizes: readSizes(v.sizes ?? '') ? undefined : 'Enter 1 to 6 whole amounts up to 10,000, with commas between them.' })}
                            onSubmit={(v) =>
                              attempt(async () => {
                                await api.saveWaterSizes(readSizes(v.sizes ?? '') ?? [])
                                close()
                                refresh()
                              })
                            }
                          >
                            {(errors) => <Field label="Sizes in ml" name="sizes" inputMode="text" autoComplete="off" maxLength={60} defaultValue={data.waterSizes.join(', ')} error={errors.sizes} hint="For example 200, 330, 750. Each becomes a button." />}
                          </Form>
                        )}
                      </ModalButton>
                    </WaterButtons>
                  </div>
                </Card>
                <Card title="Entries">
                  {logs.length ? (
                    <ul className="records">
                      {logs.map((log) => (
                        <li key={log.id}>
                          <div>
                            <strong>{formatWater(log.amount_ml)}</strong>
                            <span>{log.drunk_at?.slice(0, 5) ?? 'No time'}</span>
                          </div>
                          <RowActions name={formatWater(log.amount_ml)}>
                            <ModalButton className="small-button" label="Edit" ariaLabel={`Edit ${formatWater(log.amount_ml)}`} title="Edit water">
                              {(close) => (
                                <WaterForm
                                  log={log}
                                  day={day}
                                  today={today}
                                  onSave={async (input) => {
                                    await api.updateWater(log.id, input)
                                    close()
                                    remote.reload()
                                  }}
                                />
                              )}
                            </ModalButton>
                            <ConfirmButton
                              className="small-button"
                              label="Delete"
                              ariaLabel={`Delete ${formatWater(log.amount_ml)}`}
                              title="Delete water"
                              message={`${formatWater(log.amount_ml)} will be removed. This cannot be undone.`}
                              onConfirm={async () => {
                                await api.removeWater(log.id)
                                remote.reload()
                              }}
                            />
                          </RowActions>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="muted">No water recorded.</p>
                  )}
                </Card>
              </div>
              <Card title={`Last ${DAYS} days`} aside={<span className="muted">{`Average on recorded days: ${formatValue('water_ml', averageOf(days, 'water_ml'))}`}</span>}>
                <div className="dense-chart">
                  <BarChart max={Math.max(1, ...amounts.map((row) => row.ml))} highlight={day} bars={amounts.map(({ date, ml }) => ({ key: date, label: formatDate(date, { day: 'numeric', month: 'short' }), value: ml, text: formatWater(ml) }))} />
                </div>
                <HiddenTable caption={`Water, last ${DAYS} days`} columns={['Day', 'Water']} rows={amounts.map(({ date, ml }) => [formatDate(date), formatWater(ml)])} />
              </Card>
            </>
          )
        }}
      </RemoteView>
    </div>
  )
}
