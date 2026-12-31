import { Check } from 'lucide-react'
import { useCallback, useState } from 'react'
import { useSearchParams } from 'react-router'
import { DayStrip, lastOf } from '../components/DayStrip'
import { Field, Form, Select } from '../components/form'
import { ConfirmButton } from '../components/Modal'
import { RemoteView } from '../components/RemoteView'
import { Segments } from '../components/Tabs'
import { Card, Failure } from '../components/ui'
import { addDays, formatDate, formatNumber } from '../lib/format'
import { useAction } from '../lib/useAction'
import { attempt, useRemote, userMessage } from '../lib/useRemote'
import { useToday } from '../lib/useToday'
import { AfterPrayer } from './AfterPrayer'
import type { Amal, Fast, Reading } from './api'
import { SUGGESTED_AMAL } from './duas'
import { DuaList } from './DuaList'
import { useIslamic } from './IslamicLayout'
import { FASTS, SURAHS, type FastKind } from './shared'

const LISTS = { prayer: 'After prayer', day: 'Every day', duas: 'Duas' }
type List = keyof typeof LISTS
const isList = (value: string | null): value is List => value !== null && Object.hasOwn(LISTS, value)

export function AmalPage() {
  const [params, setParams] = useSearchParams()
  const asked = params.get('list')
  const list = isList(asked) ? asked : 'prayer'
  return (
    <div className="stack">
      <Segments label="Amal and duas" options={LISTS} value={list} onChange={(value) => setParams({ list: value }, { replace: true })} />
      {list === 'prayer' ? <AfterPrayer /> : list === 'day' ? <EveryDay /> : <DuaList />}
    </div>
  )
}

function EveryDay() {
  const { api } = useIslamic()
  const today = useToday()
  const [chosen, setChosen] = useState<string>()
  const day = chosen ?? today
  const last = lastOf(day, today)
  const remote = useRemote(
    useCallback(async () => {
      const from = addDays(last, -6)
      const [amal, logs, readings, stop, fasts] = await Promise.all([api.amal(), api.amalLogs(from, last), api.readings(from, last), api.lastStop(), api.fasts(from, last)])
      return { amal, logs, readings, stop, fasts }
    }, [api, last]),
  )
  const { data } = remote
  const marked = data && new Set([...data.logs.map((row) => row.done_on), ...data.readings.map((row) => row.read_on), ...data.fasts.map((row) => row.fasted_on)])
  return (
    <>
      <DayStrip day={day} today={today} marked={marked} onChange={setChosen} />
      <RemoteView remote={remote}>
        {({ amal, logs, readings, stop, fasts }) => (
          <>
            {amal.length ? (
              <AmalCard key={day} amal={amal} done={new Set(logs.filter((row) => row.done_on === day).map((row) => row.amal_id))} day={day} today={today} onChange={remote.reload} />
            ) : (
              <StartCard onChange={remote.reload} />
            )}
            <QuranCard key={`quran ${day}`} readings={readings.filter((row) => row.read_on === day)} stop={stop} day={day} onChange={remote.reload} />
            <FastCard fast={fasts.find((row) => row.fasted_on === day)} day={day} onChange={remote.reload} />
          </>
        )}
      </RemoteView>
    </>
  )
}

/** The first visit: a list to start from. */
function StartCard({ onChange }: { onChange: () => void }) {
  const { api } = useIslamic()
  return (
    <Card title="Daily amal">
      <p className="muted card-line">Choose what you want to do every day. You can change this later.</p>
      <Form
        submitLabel="Start my list"
        onSubmit={(values) =>
          attempt(async () => {
            const names = SUGGESTED_AMAL.filter((_, index) => values[`amal${index}`])
            await api.addAmal(names.length ? names : SUGGESTED_AMAL.slice(0, 1), 0)
            onChange()
          })
        }
      >
        {() => (
          <fieldset className="check-list">
            <legend className="sr-only">Every day</legend>
            {SUGGESTED_AMAL.map((name, index) => (
              <label key={name}>
                <input type="checkbox" name={`amal${index}`} defaultChecked={index < 4} />
                {name}
              </label>
            ))}
          </fieldset>
        )}
      </Form>
    </Card>
  )
}

function AmalCard({ amal, done, day, today, onChange }: { amal: Amal[]; done: Set<string>; day: string; today: string; onChange: () => void }) {
  const { api } = useIslamic()
  const [wanted, setWanted] = useState<Record<string, boolean>>({})
  const [failure, setFailure] = useState<string>()
  const [editing, setEditing] = useState(false)
  const { busy, failure: addFailure, run } = useAction()
  const isOn = (id: string) => wanted[id] ?? done.has(id)
  const ideas = SUGGESTED_AMAL.filter((name) => !amal.some((item) => item.name === name))
  const add = async (name: string) => {
    await api.addAmal([name], Math.max(...amal.map((item) => item.position)) + 1)
    onChange()
  }
  const tick = async (id: string, on: boolean) => {
    setWanted((all) => ({ ...all, [id]: on }))
    setFailure(undefined)
    try {
      await api.tickAmal(id, day, on)
      onChange()
    } catch (error) {
      setWanted((all) => ({ ...all, [id]: !on }))
      setFailure(userMessage(error))
    }
  }
  return (
    <Card title={day === today ? 'Daily amal' : `Daily amal, ${formatDate(day, { day: 'numeric', month: 'long' })}`} aside={<span className="muted">{`${amal.filter(({ id }) => isOn(id)).length} of ${amal.length}`}</span>}>
      <ul className={editing ? 'records' : 'records ticks'}>
        {amal.map(({ id, name }) => (
          <li key={id}>
            {editing ? (
              <>
                <div>
                  <strong>{name}</strong>
                </div>
                <ConfirmButton
                  className="small-button"
                  label="Remove"
                  ariaLabel={`Remove ${name}`}
                  title="Remove from the list"
                  message={`"${name}" and all its ticks will be deleted. This cannot be undone.`}
                  onConfirm={async () => {
                    await api.removeAmal(id)
                    onChange()
                  }}
                />
              </>
            ) : (
              <button type="button" aria-pressed={isOn(id)} aria-label={name} disabled={isOn(id) !== done.has(id)} onClick={() => void tick(id, !isOn(id))}>
                <span className="tick" aria-hidden="true">
                  <Check />
                </span>
                <strong>{name}</strong>
              </button>
            )}
          </li>
        ))}
      </ul>
      {editing && ideas.length > 0 && (
        <>
          <p className="muted card-line spaced">Tap one to add it.</p>
          <div className="segments" role="group" aria-label="Add to the list">
            {ideas.map((name) => (
              <button key={name} type="button" disabled={busy} onClick={() => run(() => add(name))}>
                {name}
              </button>
            ))}
          </div>
          <Failure>{addFailure}</Failure>
        </>
      )}
      {editing && (
        <Form
          key={amal.length}
          submitLabel="Add"
          validate={(values) => ({ name: values.name?.trim() ? undefined : 'Write what you want to do every day.' })}
          onSubmit={(values) =>
            attempt(async () => {
              await add((values.name ?? '').trim())
            })
          }
        >
          {(errors) => <Field label="Add your own" name="name" maxLength={100} autoComplete="off" error={errors.name} />}
        </Form>
      )}
      <Failure>{failure}</Failure>
      <button className="button spaced" type="button" onClick={() => setEditing(!editing)}>
        {editing ? 'Done' : 'Change the list'}
      </button>
    </Card>
  )
}

const placeText = ({ surah, ayah }: Pick<Reading, 'surah' | 'ayah'>) => (surah ? `Surah ${SURAHS[surah - 1]?.[0] ?? surah}${ayah ? `, verse ${ayah}` : ''}` : '')

function QuranCard({ readings, stop, day, onChange }: { readings: Reading[]; stop: Reading | null; day: string; onChange: () => void }) {
  const { api } = useIslamic()
  return (
    <Card title="Quran">
      {stop && <p className="card-line">{`You stopped at ${placeText(stop)}.`}</p>}
      {readings.length > 0 && (
        <ul className="records">
          {readings.map((reading) => {
            const pages = `${formatNumber(reading.pages)} ${reading.pages === 1 ? 'page' : 'pages'}`
            return (
              <li key={reading.id}>
                <div>
                  <strong>{pages}</strong>
                  {reading.surah && <span>{placeText(reading)}</span>}
                </div>
                <ConfirmButton
                  className="small-button"
                  label="Delete"
                  ariaLabel={`Delete ${pages}`}
                  title="Delete reading"
                  message={`${pages} will be deleted. This cannot be undone.`}
                  onConfirm={async () => {
                    await api.removeReading(reading.id)
                    onChange()
                  }}
                />
              </li>
            )
          })}
        </ul>
      )}
      <Form
        key={readings.length}
        submitLabel="Save reading"
        validate={(values) => {
          const pages = Number(values.pages)
          const verses = SURAHS[Number(values.surah) - 1]?.[1]
          const ayah = Number(values.ayah || 1)
          return {
            pages: pages > 0 && pages <= 1000 ? undefined : 'Enter how many pages you read.',
            ayah: !values.ayah || (verses && Number.isInteger(ayah) && ayah >= 1 && ayah <= verses) ? undefined : verses ? `This surah has ${verses} verses.` : 'Choose the surah too.',
          }
        }}
        onSubmit={(values) =>
          attempt(async () => {
            await api.addReading({ read_on: day, pages: Math.round(Number(values.pages) * 10) / 10, surah: values.surah ? Number(values.surah) : null, ayah: values.ayah ? Number(values.ayah) : null })
            onChange()
          })
        }
      >
        {(errors) => (
          <div className="field-row">
            <Field label="Pages read" name="pages" type="number" inputMode="decimal" min="0.5" step="any" error={errors.pages} />
            <Select label="Stopped at surah" name="surah" defaultValue={stop?.surah ?? ''}>
              <option value="">Not noted</option>
              {SURAHS.map(([name], index) => (
                <option key={name} value={index + 1}>
                  {`${index + 1}. ${name}`}
                </option>
              ))}
            </Select>
            <Field label="Verse" name="ayah" type="number" inputMode="numeric" min="1" max="286" error={errors.ayah} />
          </div>
        )}
      </Form>
    </Card>
  )
}

function FastCard({ fast, day, onChange }: { fast?: Fast; day: string; onChange: () => void }) {
  const { api } = useIslamic()
  const { busy, failure, run } = useAction()
  return (
    <Card title="Fasting">
      <div className="segments" role="group" aria-label="Fast of this day">
        {(Object.keys(FASTS) as FastKind[]).map((kind) => {
          const on = fast?.kind === kind
          return (
            <button key={kind} type="button" aria-pressed={on} disabled={busy} onClick={() => run(() => api.setFast(day, on ? null : kind).then(onChange))}>
              {FASTS[kind]}
            </button>
          )
        })}
      </div>
      <Failure>{failure}</Failure>
    </Card>
  )
}
