import { ClipboardList, Play, Plus } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { ConfirmButton } from '../components/Modal'
import { Filters, FoldCard, RowActions } from '../components/Phone'
import { Card, EmptyState, Failure } from '../components/ui'
import { useAction } from '../lib/useAction'
import type { Plan, PlanItem } from './api'
import { useFitness } from './FitnessLayout'
import { TEMPLATES, WEEKDAYS, count, formatSet } from './shared'

const target = (item: PlanItem) => [item.sets && count(item.sets, 'set'), formatSet(item)].filter(Boolean).join(' of ')

export function Plans() {
  const { api, data, refresh } = useFitness()
  const [search, setSearch] = useState('')
  const [archived, setArchived] = useState(false)
  const { busy, failure, run } = useAction()
  const names = new Map(data.exercises.map((item) => [item.id, item.name]))
  const found = data.plans.filter((plan) => plan.archived === archived && [plan.name, plan.notes, ...plan.exercises.map((item) => names.get(item.exercise_id))].join(' ').toLowerCase().includes(search.trim().toLowerCase()))
  const archive = (plan: Plan) =>
    run(async () => {
      await api.updatePlan(plan.id, { archived: !plan.archived })
      refresh()
    })
  return (
    <div className="stack">
      <div className="toolbar">
        <Filters inUse={[search, archived && 'archived']}>
          <label>
            Search
            <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Plan or exercise" />
          </label>
          <label>
            Show
            <select value={archived ? 'archived' : 'active'} onChange={(event) => setArchived(event.target.value === 'archived')}>
              <option value="active">Active</option>
              <option value="archived">Archived</option>
            </select>
          </label>
        </Filters>
        <Link className="button primary push" to="/fitness/plans/new">
          <Plus aria-hidden="true" />
          New plan
        </Link>
      </div>
      <Failure>{failure}</Failure>
      {!archived && (
        <FoldCard title="Start from a routine" when={data.plans.length > 0}>
          <p className="muted card-line">Fills in common exercises that you can change before saving.</p>
          <div className="actions">
            {Object.entries(TEMPLATES).map(([key, template]) => (
              <Link key={key} className="button" to={`/fitness/plans/new?from=${key}`}>
                {template.name}
              </Link>
            ))}
          </div>
        </FoldCard>
      )}
      {found.length ? (
        <div className="card-grid">
          {found.map((plan) => (
            <Card key={plan.id} title={plan.name} aside={<Link to={`/fitness/plans/${plan.id}`} aria-label={`Edit ${plan.name}`}>Edit</Link>}>
              <p className="muted card-line">{plan.weekdays.length ? [...plan.weekdays].sort((a, b) => a - b).map((day) => WEEKDAYS[day]).join(', ') : 'No fixed days'}</p>
              <ul className="plain-list">
                {plan.exercises.map((item, index) => (
                  <li key={index}>{[names.get(item.exercise_id), target(item)].filter(Boolean).join(': ')}</li>
                ))}
              </ul>
              {plan.notes && <p className="note spaced">{plan.notes}</p>}
              <div className="spaced">
                <RowActions
                  name={plan.name}
                  main={
                    !plan.archived && (
                      <Link className="button primary" to={`/fitness/log?plan=${plan.id}`} aria-label={`Start ${plan.name}`}>
                        <Play aria-hidden="true" />
                        Start
                      </Link>
                    )
                  }
                >
                  <button className="button" type="button" disabled={busy} aria-label={`${plan.archived ? 'Restore' : 'Archive'} ${plan.name}`} onClick={() => archive(plan)}>
                    {plan.archived ? 'Restore' : 'Archive'}
                  </button>
                  <ConfirmButton
                    className="button danger"
                    label="Delete"
                    ariaLabel={`Delete ${plan.name}`}
                    title="Delete plan"
                    message={`${plan.name} will be deleted. Workouts done with it are kept. This cannot be undone.`}
                    onConfirm={async () => {
                      await api.removePlan(plan.id)
                      refresh()
                    }}
                  />
                </RowActions>
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <EmptyState icon={ClipboardList} title={archived ? 'No archived plans' : data.plans.some((plan) => !plan.archived) ? 'No matching plans' : 'No plans yet'}>
          {archived ? 'Plans you archive appear here.' : 'A plan holds your exercises, targets and training days.'}
        </EmptyState>
      )}
    </div>
  )
}
