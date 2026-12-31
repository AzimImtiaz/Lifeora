import { Check, ChevronDown } from 'lucide-react'
import { useCallback, useRef, useState } from 'react'
import { DayStrip, lastOf } from '../components/DayStrip'
import { RemoteView } from '../components/RemoteView'
import { Segments } from '../components/Tabs'
import { Card, Failure } from '../components/ui'
import { addDays } from '../lib/format'
import { useRemote, userMessage } from '../lib/useRemote'
import { AFTER_JUMUAH, AFTER_PRAYER, type PrayerAmal } from './afterPrayerList'
import { useIslamic } from './IslamicLayout'
import { FARD_NAMES, nameOf, type Fard } from './shared'
import { usePrayerTimes } from './usePrayerTimes'

/** What is read after each prayer. It opens on the prayer whose time it is. */
export function AfterPrayer() {
  const { api } = useIslamic()
  const { today, moment, day: usual } = usePrayerTimes()
  const [chosenDay, setDay] = useState<string>()
  const [chosenPrayer, setPrayer] = useState<Fard>()
  // Ticks of this visit. They stay in front of what was loaded, so a slow answer never takes one back.
  const [mine, setMine] = useState<Record<string, string[]>>({})
  const [failure, setFailure] = useState<string>()
  const queue = useRef(Promise.resolve())
  const day = chosenDay ?? usual
  const prayer = chosenPrayer ?? moment?.current?.prayer ?? 'fajr'
  const last = lastOf(day, today)
  const remote = useRemote(useCallback(() => api.prayerAmal(addDays(last, -6), last), [api, last]))
  const names = Object.fromEntries(FARD_NAMES.map((name) => [name, nameOf(name, day)])) as Record<Fard, string>
  const items = names[prayer] === "Jumu'ah" ? [...AFTER_JUMUAH, ...AFTER_PRAYER] : AFTER_PRAYER
  const key = `${day} ${prayer}`

  const save = (list: string[]) => {
    setMine((all) => ({ ...all, [key]: list }))
    setFailure(undefined)
    // One after the other, so the last list is also the one that stays.
    queue.current = queue.current.then(async () => {
      try {
        await api.setPrayerAmal(day, prayer, list)
      } catch (error) {
        setMine((all) => Object.fromEntries(Object.entries(all).filter(([name]) => name !== key)))
        setFailure(userMessage(error))
      }
      remote.reload()
    })
  }
  return (
    <>
      <DayStrip day={day} today={today} marked={remote.data && new Set(remote.data.map((row) => row.done_on))} onChange={setDay} />
      <Segments label="After which prayer" options={names} value={prayer} onChange={setPrayer} />
      <RemoteView remote={remote}>
        {(rows) => {
          const done = mine[key] ?? rows.find((row) => row.done_on === day && row.prayer === prayer)?.done ?? []
          return (
            <Card title={`After ${names[prayer]}`} aside={<span className="muted">{`${items.filter(({ id }) => done.includes(id)).length} of ${items.length}`}</span>}>
              <p className="muted card-line">Tick what you have read. Tap a name to read it.</p>
              <Failure>{failure}</Failure>
              <ul className="after-prayer" key={key}>
                {items.map((item) => (
                  <Item key={item.id} item={item} on={done.includes(item.id)} onTick={(on) => save(on ? [...done, item.id] : done.filter((id) => id !== item.id))} />
                ))}
              </ul>
            </Card>
          )
        }}
      </RemoteView>
      <p className="after-list muted">None of these is a duty, and the list is not a rule for every prayer. Ask a scholar about anything you are not sure of.</p>
    </>
  )
}

function Item({ item, on, onTick }: { item: PrayerAmal; on: boolean; onTick: (on: boolean) => void }) {
  return (
    <li>
      <button type="button" aria-pressed={on} aria-label={item.title} onClick={() => onTick(!on)}>
        <span className="tick" aria-hidden="true">
          <Check />
        </span>
      </button>
      <details>
        <summary>
          <strong lang="bn">{item.title}</strong>
          <ChevronDown aria-hidden="true" />
        </summary>
        <div className="dua">
          <p className="arabic" lang="ar" dir="rtl">
            {item.arabic}
          </p>
          <p lang="bn">{item.text}</p>
          {item.note && (
            <p className="muted" lang="bn">
              {item.note}
            </p>
          )}
          {item.source && <p className="muted">{item.source}</p>}
        </div>
      </details>
    </li>
  )
}
