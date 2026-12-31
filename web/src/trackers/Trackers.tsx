import type { SupabaseClient } from '@supabase/supabase-js'
import { ClipboardList, Plus } from 'lucide-react'
import { useCallback, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useAuth } from '../auth/context'
import { Filters } from '../components/Phone'
import { ModalButton } from '../components/Modal'
import { RemoteView } from '../components/RemoteView'
import { Segments } from '../components/Tabs'
import { Card, EmptyState, PageHeader } from '../components/ui'
import { formatNumber } from '../lib/format'
import { useRemote } from '../lib/useRemote'
import { useToday } from '../lib/useToday'
import { createTrackersApi, type Tracker } from './api'
import { TrackerForm } from './forms'
import { FREQUENCIES, dueText, nextOn } from './shared'

/** The address requires sign-in, so there is always an account here. */
export function Trackers() {
  const auth = useAuth()
  return auth.status === 'signedIn' ? <TrackerList key={auth.user.id} client={auth.client} /> : null
}

const SORTS = { due: 'Next due', name: 'Name', records: 'Most records' }
type Sort = keyof typeof SORTS

function TrackerList({ client }: { client: SupabaseClient }) {
  const api = useMemo(() => createTrackersApi(client), [client])
  const today = useToday()
  const navigate = useNavigate()
  const remote = useRemote(useCallback(() => api.trackers(), [api]))
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [sort, setSort] = useState<Sort>('due')
  const [shown, setShown] = useState<'active' | 'archived'>('active')
  const categories = [...new Set((remote.data ?? []).flatMap((tracker) => tracker.category_name ?? []))].sort((a, b) => a.localeCompare(b))
  const order: Record<Sort, (a: Tracker, b: Tracker) => number> = {
    due: (a, b) => nextOn(a, today).localeCompare(nextOn(b, today)),
    name: (a, b) => a.name.localeCompare(b.name),
    records: (a, b) => b.records - a.records,
  }
  return (
    <>
      <PageHeader title="Trackers" summary="Follow anything you like, with your own fields." />
      <div className="stack">
        <div className="toolbar">
          <Filters inUse={[search, category, shown === 'archived' && shown]}>
            <label>
              Search
              <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name or description" />
            </label>
            {categories.length > 0 && (
              <label>
                Category
                <select value={category} onChange={(event) => setCategory(event.target.value)}>
                  <option value="">All</option>
                  {categories.map((name) => (
                    <option key={name}>{name}</option>
                  ))}
                </select>
              </label>
            )}
            <label>
              Sort by
              <select value={sort} onChange={(event) => setSort(event.target.value as Sort)}>
                {Object.entries(SORTS).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <Segments label="Trackers shown" options={{ active: 'Active', archived: 'Archived' }} value={shown} onChange={setShown} />
          </Filters>
          <ModalButton
            className="button primary push"
            title="New tracker"
            label={
              <>
                <Plus aria-hidden="true" />
                New tracker
              </>
            }
          >
            {(close) => (
              <TrackerForm
                categories={categories}
                onSave={async (input, fields) => {
                  const id = await api.addTracker(input, fields)
                  close()
                  await navigate(`/trackers/${id}`)
                }}
              />
            )}
          </ModalButton>
        </div>
        <RemoteView remote={remote}>
          {(trackers) => {
            const word = search.trim().toLowerCase()
            const group = trackers.filter((tracker) => tracker.archived === (shown === 'archived'))
            const found = group.filter((tracker) => (!category || tracker.category_name === category) && `${tracker.name} ${tracker.description}`.toLowerCase().includes(word)).sort(order[sort])
            if (!found.length)
              return (
                <EmptyState icon={ClipboardList} title={group.length ? 'No matching trackers' : shown === 'archived' ? 'No archived trackers' : 'No trackers yet'}>
                  {group.length ? 'Change the search or the category.' : shown === 'archived' ? 'Trackers you archive are kept here.' : 'Create one for reading, sleep, car costs or anything else, and choose what to write down.'}
                </EmptyState>
              )
            return (
              <div className="card-grid">
                {found.map((tracker) => {
                  const due = dueText(tracker, today)
                  return (
                    <Card key={tracker.id} title={tracker.name} aside={<Link to={`/trackers/${tracker.id}`} aria-label={`Open ${tracker.name}`}>Open</Link>}>
                      <p className={due.late ? 'status-text late card-line' : 'status-text card-line'}>{due.text}</p>
                      <p className="muted">{[tracker.category_name, FREQUENCIES[tracker.frequency], `${formatNumber(tracker.records)} ${tracker.records === 1 ? 'record' : 'records'}`].filter(Boolean).join(' · ')}</p>
                      {tracker.description && <p className="muted">{tracker.description}</p>}
                      {!tracker.archived && (
                        <Link className="button spaced" to={`/trackers/${tracker.id}?add=1`} aria-label={`Add record: ${tracker.name}`}>
                          <Plus aria-hidden="true" />
                          Add record
                        </Link>
                      )}
                    </Card>
                  )
                })}
              </div>
            )
          }}
        </RemoteView>
      </div>
    </>
  )
}
