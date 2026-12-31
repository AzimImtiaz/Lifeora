import { Dumbbell, Plus } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { Filters } from '../components/Phone'
import { ModalButton } from '../components/Modal'
import { Card, EmptyState, Failure } from '../components/ui'
import { useAction } from '../lib/useAction'
import { useFitness } from './FitnessLayout'
import { ExerciseForm } from './forms'
import { COMMON_EXERCISES, KINDS, bestOf, count, formatBest, missing } from './shared'

export function Exercises() {
  const { api, data, refresh } = useFitness()
  const [search, setSearch] = useState('')
  const [group, setGroup] = useState('')
  const [archived, setArchived] = useState(false)
  const { busy, failure, run } = useAction()
  const groups = [...new Set(data.exercises.flatMap((item) => item.muscle_group ?? []))].sort()
  const found = data.exercises.filter((item) => item.archived === archived && (!group || item.muscle_group === group) && `${item.name} ${item.muscle_group ?? ''} ${item.notes}`.toLowerCase().includes(search.trim().toLowerCase()))
  const common = missing(COMMON_EXERCISES, data.exercises)
  return (
    <div className="stack">
      <div className="toolbar">
        <Filters inUse={[search, group, archived && 'archived']}>
          <label>
            Search
            <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name or muscle group" />
          </label>
          <label>
            Muscle group
            <select value={group} onChange={(event) => setGroup(event.target.value)}>
              <option value="">All</option>
              {groups.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
          <label>
            Show
            <select value={archived ? 'archived' : 'active'} onChange={(event) => setArchived(event.target.value === 'archived')}>
              <option value="active">Active</option>
              <option value="archived">Archived</option>
            </select>
          </label>
        </Filters>
        <ModalButton
          className="button primary push"
          title="Add exercise"
          label={
            <>
              <Plus aria-hidden="true" />
              Add exercise
            </>
          }
        >
          {(close) => (
            <ExerciseForm
              groups={groups}
              onSave={async (input) => {
                await api.addExercises([input])
                close()
                refresh()
              }}
            />
          )}
        </ModalButton>
      </div>
      <Failure>{failure}</Failure>
      {found.length ? (
        <Card title={archived ? 'Archived exercises' : 'Exercise library'} aside={<span className="muted">{count(found.length, 'exercise')}</span>}>
          <ul className="records">
            {found.map((item) => {
              const rows = data.history.filter((row) => row.exercise_id === item.id)
              const best = bestOf(item.kind, rows)
              return (
                <li key={item.id}>
                  <div>
                    <strong>
                      <Link className="plain-link" to={`/fitness/exercises/${item.id}`}>
                        {item.name}
                      </Link>
                    </strong>
                    <span>{[item.muscle_group, KINDS[item.kind], rows.length ? `Done in ${count(rows.length, 'workout')}` : 'Not done yet'].filter(Boolean).join(' · ')}</span>
                  </div>
                  {best !== null && <span className="tag">{`Best ${formatBest(item.kind, best)}`}</span>}
                </li>
              )
            })}
          </ul>
        </Card>
      ) : (
        <EmptyState icon={Dumbbell} title={data.exercises.length ? 'No matching exercises' : 'Your library is empty'}>
          {data.exercises.length ? 'Try another search or filter.' : 'Add your own exercises, or start with common ones.'}
        </EmptyState>
      )}
      {!archived && common.length > 0 && (
        <div className="actions">
          <button
            className="button"
            type="button"
            disabled={busy}
            onClick={() =>
              run(async () => {
                await api.addExercises(common)
                refresh()
              })
            }
          >
            {`Add ${count(common.length, 'common exercise')}`}
          </button>
        </div>
      )}
    </div>
  )
}
