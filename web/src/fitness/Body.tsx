import { Camera, Download, Plus, Ruler } from 'lucide-react'
import { useCallback, useState } from 'react'
import { Filters, RowActions, useAsked } from '../components/Phone'
import { LineChart } from '../components/LineChart'
import { ConfirmButton, ModalButton } from '../components/Modal'
import { RemoteView } from '../components/RemoteView'
import { Segments } from '../components/Tabs'
import { Card, EmptyState, Figures } from '../components/ui'
import { downloadFile, toCsv } from '../lib/csv'
import { addDays, formatDate, formatNumber } from '../lib/format'
import { useRemote } from '../lib/useRemote'
import { useToday } from '../lib/useToday'
import { BODY_FIELDS, BODY_KEYS, type BodyField, type Measurement, type Photo } from './api'
import { useFitness } from './FitnessLayout'
import { MeasurementForm, PhotoForm } from './forms'
import { preparePhoto } from '../lib/picture'
import { POSES, latestOf } from './shared'

const SPANS = { '90': '3 months', '365': '1 year', all: 'All' }
const PAGE = 20
const amount = (key: BodyField, value: number) => `${formatNumber(value)} ${BODY_FIELDS[key].unit}`
const listOf = (row: Measurement) => BODY_KEYS.flatMap((key) => (row[key] === null ? [] : [`${BODY_FIELDS[key].label} ${amount(key, row[key])}`])).join(', ')

export function Body() {
  const { api, data, refresh } = useFitness()
  const today = useToday()
  const add = useAsked('add')
  const [field, setField] = useState<BodyField>('weight_kg')
  const [span, setSpan] = useState<keyof typeof SPANS>('90')
  const [limit, setLimit] = useState(PAGE)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const { measurements } = data
  const recorded = BODY_KEYS.filter((key) => measurements.some((row) => row[key] !== null))
  const shown = recorded.includes(field) ? field : (recorded[0] ?? 'weight_kg')
  const start = span === 'all' ? '' : addDays(today, -Number(span))
  const points = measurements.flatMap((row) => (row[shown] === null || row.measured_on < start ? [] : [{ day: row.measured_on, value: row[shown] }]))
  const change = points.length > 1 ? (points.at(-1)?.value ?? 0) - (points[0]?.value ?? 0) : null
  const goal = shown === 'weight_kg' ? data.goals.find((item) => item.status === 'active' && item.metric === 'body_weight') : undefined
  const rows = measurements.filter((row) => (!from || row.measured_on >= from) && (!to || row.measured_on <= to)).reverse()
  return (
    <div className="stack">
      <div className="toolbar">
        <button
          className="button"
          type="button"
          disabled={!measurements.length}
          onClick={() =>
            downloadFile(
              `lifeora-body-${today}.csv`,
              toCsv([['Date', ...BODY_KEYS.map((key) => `${BODY_FIELDS[key].label} ${BODY_FIELDS[key].unit}`), 'Notes'], ...rows.map((row) => [row.measured_on, ...BODY_KEYS.map((key) => row[key] ?? ''), row.notes])]),
              'text/csv',
            )
          }
        >
          <Download aria-hidden="true" />
          Export CSV
        </button>
        <ModalButton
          className="button primary push"
          title="Add measurements"
          startOpen={add}
          label={
            <>
              <Plus aria-hidden="true" />
              Add measurements
            </>
          }
        >
          {(close) => (
            <MeasurementForm
              today={today}
              onSave={async (input) => {
                await api.addMeasurement(input)
                close()
                refresh()
              }}
            />
          )}
        </ModalButton>
      </div>
      {measurements.length ? (
        <>
          <Card title="Latest">
            <Figures
              figures={recorded.map((key) => {
                const latest = latestOf(measurements, key)
                return [BODY_FIELDS[key].label, latest ? amount(key, latest.value) : '']
              })}
            />
          </Card>
          <Card title="Trend">
            <div className="toolbar spaced-below">
              <label>
                Measurement
                <select value={shown} onChange={(event) => setField(event.target.value as BodyField)}>
                  {recorded.map((key) => (
                    <option key={key} value={key}>
                      {BODY_FIELDS[key].label}
                    </option>
                  ))}
                </select>
              </label>
              <Segments label="Period" options={SPANS} value={span} onChange={setSpan} />
            </div>
            {points.length ? (
              <>
                <LineChart points={points} unit={BODY_FIELDS[shown].unit} target={goal?.target} />
                {change !== null && <p className="muted spaced">{change ? `${change > 0 ? 'Up' : 'Down'} ${amount(shown, Math.abs(change))} since ${formatDate(points[0]?.day ?? today)}` : `No change since ${formatDate(points[0]?.day ?? today)}`}</p>}
              </>
            ) : (
              <p className="muted">Nothing was recorded in this period.</p>
            )}
          </Card>
          <Card title="Measurement history">
            <div className="toolbar spaced-below">
              <Filters inUse={[from, to]}>
                <label>
                  From
                  <input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
                </label>
                <label>
                  To
                  <input type="date" value={to} onChange={(event) => setTo(event.target.value)} />
                </label>
              </Filters>
            </div>
            <ul className="records">
              {rows.slice(0, limit).map((row) => (
                <li key={row.id}>
                  <div>
                    <strong>{formatDate(row.measured_on)}</strong>
                    <span>{listOf(row)}</span>
                    {row.notes && <span>{row.notes}</span>}
                  </div>
                  <RowActions name={formatDate(row.measured_on)}>
                    <ModalButton className="small-button" label="Edit" ariaLabel={`Edit measurements of ${formatDate(row.measured_on)}`} title="Edit measurements">
                      {(close) => (
                        <MeasurementForm
                          measurement={row}
                          today={today}
                          onSave={async (input) => {
                            await api.updateMeasurement(row.id, input)
                            close()
                            refresh()
                          }}
                        />
                      )}
                    </ModalButton>
                    <ConfirmButton
                      className="small-button"
                      label="Delete"
                      ariaLabel={`Delete measurements of ${formatDate(row.measured_on)}`}
                      title="Delete measurements"
                      message={`The measurements of ${formatDate(row.measured_on)} will be deleted. This cannot be undone.`}
                      onConfirm={async () => {
                        await api.removeMeasurement(row.id)
                        refresh()
                      }}
                    />
                  </RowActions>
                </li>
              ))}
            </ul>
            {!rows.length && <p className="muted">Nothing was recorded between these dates.</p>}
            {rows.length > limit && (
              <button className="button" type="button" onClick={() => setLimit(limit + PAGE)}>
                Show more
              </button>
            )}
          </Card>
        </>
      ) : (
        <EmptyState icon={Ruler} title="No measurements yet">
          Add your weight or any other measurement to see how it changes.
        </EmptyState>
      )}
      <Photos />
    </div>
  )
}

const PHOTOS = 8

function Photos() {
  const { api } = useFitness()
  const today = useToday()
  const [pose, setPose] = useState('')
  const [limit, setLimit] = useState(PHOTOS)
  const remote = useRemote(useCallback(() => api.photos(), [api]))
  return (
    <Card
      title="Progress photos"
      aside={
        <ModalButton className="small-button" label="Add photo" title="Add photo">
          {(close) => (
            <PhotoForm
              today={today}
              onSave={async (input, file) => {
                if (!file) return
                await api.addPhoto(input, await preparePhoto(file))
                close()
                remote.reload()
              }}
            />
          )}
        </ModalButton>
      }
    >
      <p className="muted card-line">Private to your account. Photos have no public link.</p>
      <RemoteView remote={remote}>
        {(photos) => {
          const found = photos.filter((photo) => !pose || photo.pose === pose)
          if (!photos.length) return <p className="muted">No photos yet.</p>
          return (
            <>
              <div className="toolbar spaced-below">
                <label>
                  View
                  <select value={pose} onChange={(event) => setPose(event.target.value)}>
                    <option value="">All</option>
                    {Object.entries(POSES).map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {!found.length && <p className="muted">No photos of this view.</p>}
              <ul className="photo-grid">
                {found.slice(0, limit).map((photo) => (
                  <PhotoCard key={photo.id} photo={photo} reload={remote.reload} />
                ))}
              </ul>
              {found.length > limit && (
                <button className="button" type="button" onClick={() => setLimit(limit + PHOTOS)}>
                  Show more
                </button>
              )}
            </>
          )
        }}
      </RemoteView>
    </Card>
  )
}

function PhotoCard({ photo, reload }: { photo: Photo; reload: () => void }) {
  const { api } = useFitness()
  const today = useToday()
  const picture = useRemote(useCallback(() => api.readPhoto(photo.path), [api, photo.path]))
  const name = `${POSES[photo.pose]}, ${formatDate(photo.taken_on)}`
  const image = picture.data && <img src={picture.data} alt={`Progress photo: ${name}`} />
  return (
    <li>
      {image ? (
        <ModalButton className="photo" ariaLabel={`Open photo: ${name}`} title={name} label={image}>
          {() => (
            <>
              {image}
              {photo.notes && <p className="note spaced">{photo.notes}</p>}
            </>
          )}
        </ModalButton>
      ) : (
        <div className="photo">
          {picture.error ? (
            <button className="small-button" type="button" onClick={picture.reload}>
              Could not load. Try again
            </button>
          ) : (
            <Camera aria-hidden="true" />
          )}
        </div>
      )}
      <strong>{formatDate(photo.taken_on)}</strong>
      <span className="muted">{POSES[photo.pose]}</span>
      <div className="actions">
        <ModalButton className="small-button" label="Edit" ariaLabel={`Edit photo: ${name}`} title="Edit photo">
          {(close) => (
            <PhotoForm
              photo={photo}
              today={today}
              onSave={async (input) => {
                await api.updatePhoto(photo.id, input)
                close()
                reload()
              }}
            />
          )}
        </ModalButton>
        <ConfirmButton
          className="small-button"
          label="Delete"
          ariaLabel={`Delete photo: ${name}`}
          title="Delete photo"
          message="This photo will be deleted. This cannot be undone."
          onConfirm={async () => {
            await api.removePhoto(photo)
            reload()
          }}
        />
      </div>
    </li>
  )
}
