import { useCallback, useState } from 'react'
import { Link } from 'react-router'
import { DayStrip, lastOf } from '../components/DayStrip'
import { Form, Select } from '../components/form'
import { ModalButton } from '../components/Modal'
import { RemoteView } from '../components/RemoteView'
import { Card } from '../components/ui'
import { addDays, formatDate, formatMinutes } from '../lib/format'
import { useRemote } from '../lib/useRemote'
import { useIslamic } from './IslamicLayout'
import { PrayerList } from './PrayerList'
import { CITIES, DISTRICTS, findPlace } from './places'
import { isFard, nameOf } from './shared'
import { ASR, clock, defaultsFor, hijriDate, METHODS, saveTimeSettings, timesFor, type Method, type TimeSettings } from './times'
import { usePrayerTimes } from './usePrayerTimes'

export function PrayersPage() {
  const { api } = useIslamic()
  const { settings, now, today, moment, day: usual } = usePrayerTimes()
  const [chosen, setChosen] = useState<string>()
  const day = chosen ?? usual
  const last = lastOf(day, today)
  const remote = useRemote(useCallback(() => api.prayers(addDays(last, -6), last), [api, last]))
  const place = settings && findPlace(settings.place)
  const times = settings && place ? timesFor(day, place, settings) : null
  return (
    <div className="stack">
      <TimeCard settings={settings} now={now} today={today} moment={moment} />
      <DayStrip day={day} today={today} marked={remote.data && new Set(remote.data.map((row) => row.prayed_on))} onChange={setChosen} />
      <RemoteView remote={remote}>
        {(all) => {
          const rows = all.filter((row) => row.prayed_on === day)
          return (
            <Card title={formatDate(day, { weekday: 'long', day: 'numeric', month: 'long' })} aside={<span className="muted">{`${rows.filter((row) => isFard(row.prayer)).length} of 5`}</span>}>
              <PrayerList key={day} api={api} day={day} rows={rows} times={times} current={day === usual ? moment?.current?.prayer : undefined} extras onChange={remote.reload} />
              <p className="after-list">
                <Link to="/islamic/amal?list=prayer">Amal after prayer</Link>
              </p>
            </Card>
          )
        }}
      </RemoteView>
    </div>
  )
}

type Now = Pick<ReturnType<typeof usePrayerTimes>, 'settings' | 'now' | 'today' | 'moment'>

/** Whose time it is and what comes next. */
function TimeCard({ settings, now, today, moment }: Now) {
  if (!settings)
    return (
      <Card title="Prayer times">
        <p className="muted card-line">Choose where you live to see the time of each prayer. It stays on this device.</p>
        <PlaceButton settings={null} label="Choose your place" primary />
      </Card>
    )
  const hijri = hijriDate(today, settings.hijri)
  return (
    <Card title={hijri || 'Prayer times'} aside={<PlaceButton settings={settings} label={settings.place} />}>
      {moment ? (
        <div className="prayer-now">
          <p>
            <span className="muted">{moment.current ? 'Now' : 'Next'}</span>
            <strong>{nameOf(moment.current?.prayer ?? moment.next.prayer, today)}</strong>
            <span>{moment.current ? `until ${clock(moment.current.until)}` : `at ${clock(moment.next.at)}`}</span>
          </p>
          <p>
            <span className="muted">{`${nameOf(moment.next.prayer, today)} in`}</span>
            <strong>{formatMinutes(Math.max(1, Math.round((moment.next.at.getTime() - now.getTime()) / 60_000)))}</strong>
            <span>{`at ${clock(moment.next.at)}`}</span>
          </p>
        </div>
      ) : (
        <p className="muted">The sun does not rise or set there today, so the times cannot be calculated.</p>
      )}
    </Card>
  )
}

function PlaceButton({ settings, label, primary = false }: { settings: TimeSettings | null; label: string; primary?: boolean }) {
  return (
    <ModalButton className={primary ? 'button primary' : 'small-button'} label={label} ariaLabel={settings ? `Prayer time settings, ${label}` : undefined} title="Prayer time settings">
      {(close) => <PlaceForm settings={settings} close={close} />}
    </ModalButton>
  )
}

function PlaceForm({ settings, close }: { settings: TimeSettings | null; close: () => void }) {
  const [values, setValues] = useState(settings ?? defaultsFor('Dhaka'))
  return (
    <Form
      submitLabel="Save"
      onSubmit={async () => {
        saveTimeSettings(values)
        close()
        return undefined
      }}
    >
      {() => (
        <>
          <Select label="Your place" name="place" value={values.place} onChange={(event) => setValues(defaultsFor(event.target.value))}>
            <optgroup label="Bangladesh">
              {DISTRICTS.map(([name]) => (
                <option key={name}>{name}</option>
              ))}
            </optgroup>
            <optgroup label="Other cities">
              {CITIES.map(([name]) => (
                <option key={name}>{name}</option>
              ))}
            </optgroup>
          </Select>
          <details className="more">
            <summary>More settings</summary>
            <div className="form">
              <Select label="Asr begins" name="asr" value={values.asr} onChange={(event) => setValues({ ...values, asr: event.target.value as TimeSettings['asr'] })}>
                {Object.entries(ASR).map(([value, text]) => (
                  <option key={value} value={value}>
                    {text}
                  </option>
                ))}
              </Select>
              <Select label="Fajr and Isha by" name="method" value={values.method} onChange={(event) => setValues({ ...values, method: event.target.value as Method })}>
                {Object.entries(METHODS).map(([value, method]) => (
                  <option key={value} value={value}>
                    {method.label}
                  </option>
                ))}
              </Select>
              <Select label="Islamic date" name="hijri" value={values.hijri} onChange={(event) => setValues({ ...values, hijri: Number(event.target.value) })}>
                <option value={-1}>One day after Makkah</option>
                <option value={0}>As in Makkah</option>
                <option value={1}>One day before Makkah</option>
              </Select>
            </div>
          </details>
          <p className="muted">Calculated from the position of the sun, on the clock of this device. It can differ from your mosque by a few minutes, so follow the mosque where they differ.</p>
        </>
      )}
    </Form>
  )
}
