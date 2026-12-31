import { useRef, useState } from 'react'
import { Failure } from '../components/ui'
import { userMessage } from '../lib/useRemote'
import type { IslamicApi } from './api'
import { EXTRA, FARD_NAMES, HOW, HOWS, nameOf, type Extra, type Fard, type How, type Prayer, type PrayerRow } from './shared'
import { clock, type Times } from './times'

/** The five prayers of a day with three buttons each. One tap saves, the same tap again takes it back. */
export function PrayerList({ api, day, rows, times, current, extras = false, onChange }: { api: IslamicApi; day: string; rows: PrayerRow[]; times?: Times | null; current?: Fard; extras?: boolean; onChange: () => void }) {
  /** What was just tapped. It shows at once, so all five can be marked without waiting. */
  const [wanted, setWanted] = useState<Partial<Record<Prayer, How | null>>>({})
  const [failure, setFailure] = useState<string>()
  // Two taps on one prayer must arrive in their order.
  const queue = useRef(Promise.resolve())
  const saved = (prayer: Prayer) => rows.find((row) => row.prayer === prayer)?.how ?? null
  const shown = (prayer: Prayer) => (prayer in wanted ? wanted[prayer] : saved(prayer)) ?? null

  const mark = (prayer: Prayer, how: How | null) => {
    const before = shown(prayer)
    setWanted((all) => ({ ...all, [prayer]: how }))
    setFailure(undefined)
    queue.current = queue.current.then(async () => {
      try {
        await api.mark(day, prayer, how)
        onChange()
      } catch (error) {
        setWanted((all) => ({ ...all, [prayer]: before }))
        setFailure(userMessage(error))
      }
    })
  }

  return (
    <>
      <ul className="records prayers">
        {FARD_NAMES.map((prayer) => {
          const name = nameOf(prayer, day)
          const how = shown(prayer)
          return (
            <li key={prayer} className={prayer === current ? 'current' : undefined}>
              <div>
                <strong>{name}</strong>
                <span>{[times && clock(times[prayer]), prayer === current && 'now'].filter(Boolean).join(', ')}</span>
              </div>
              <div className="segments" role="group" aria-label={name}>
                {HOWS.map((option) => (
                  <button key={option} type="button" aria-pressed={how === option} aria-label={`${name}: ${HOW[option]}`} onClick={() => mark(prayer, how === option ? null : option)}>
                    {HOW[option]}
                  </button>
                ))}
              </div>
            </li>
          )
        })}
      </ul>
      {extras && (
        <>
          <h3>Extra prayers</h3>
          <div className="segments">
            {(Object.keys(EXTRA) as Extra[]).map((prayer) => (
              <button key={prayer} type="button" aria-pressed={shown(prayer) !== null} onClick={() => mark(prayer, shown(prayer) ? null : 'alone')}>
                {EXTRA[prayer]}
              </button>
            ))}
          </div>
        </>
      )}
      <Failure>{failure}</Failure>
    </>
  )
}
