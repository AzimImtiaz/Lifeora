import { useCallback } from 'react'
import { Link, useSearchParams } from 'react-router'
import { ConfirmButton, ModalButton } from '../components/Modal'
import { PeriodNav } from '../components/PeriodNav'
import { RowActions, usePhone } from '../components/Phone'
import { RemoteView } from '../components/RemoteView'
import { Card, Failure, Figures } from '../components/ui'
import { isDateKey } from '../lib/format'
import { useAction } from '../lib/useAction'
import { useRemote } from '../lib/useRemote'
import { useToday } from '../lib/useToday'
import type { Entry, Planned } from './api'
import { useFood } from './FoodLayout'
import { PortionText, TargetMeter, WaterButtons, plusLabel } from './food-ui'
import { EntryForm } from './forms'
import { NUTRIENT_KEYS, TARGETS, TARGET_KEYS, count, formatValue, formatWater, mealName, totalOf, byMeal } from './shared'

export function Diary() {
  const { api, data } = useFood()
  const today = useToday()
  const phone = usePhone()
  const [search, setSearch] = useSearchParams()
  const asked = search.get('day')
  const day = isDateKey(asked) ? asked : today
  const remote = useRemote(
    useCallback(async () => {
      const [entries, planned, days] = await Promise.all([api.entries(day, day), api.planned(day, day), api.days(day, day)])
      return { entries, planned, totals: days[0] }
    }, [api, day]),
  )
  const past = day <= today
  const favorites = data.foods.filter((food) => food.favorite)
  const addButton = (props: { label: React.ReactNode; className: string; ariaLabel?: string }, start: { food?: (typeof favorites)[number]; meal?: Entry['meal_type'] } = {}) => (
    <ModalButton {...props} title="Add food">
      {(close) => (
        <EntryForm
          food={start.food}
          meal={start.meal ?? undefined}
          day={day}
          today={today}
          onSave={async (input) => {
            await api.addEntry(input)
            close()
            remote.reload()
          }}
        />
      )}
    </ModalButton>
  )
  return (
    <div className="stack">
      <div className="toolbar">
        <PeriodNav period="day" day={day} weekStartsOn={data.weekStartsOn} onChange={(next) => setSearch(next === today ? {} : { day: next })} />
        {past && <div className="push">{addButton({ label: plusLabel('Add food'), className: 'button primary' })}</div>}
      </div>
      <RemoteView remote={remote}>
        {({ entries, planned, totals }) => {
          const open = planned.filter((row) => !row.eaten_id)
          const plannedTotal = totalOf(planned)
          const values = { ...totalOf(entries), water_ml: totals?.water_ml ?? null }
          const targets = TARGET_KEYS.flatMap((key) => (data.targets[key] ? [[key, data.targets[key]] as const] : []))
          const others = NUTRIENT_KEYS.filter((key) => !data.targets[key])
          const unknown = entries.filter((row) => row.calories === null).length
          const estimates = entries.filter((row) => row.estimated).length
          return (
            <>
              <div className="columns">
                <Card title="Daily total">
                  {targets.map(([key, target]) => key !== 'water_ml' && <TargetMeter key={key} name={key} value={values[key]} target={target} />)}
                  {others.length > 0 &&
                    (phone && targets.length > 0 ? (
                      <p className="muted spaced">{others.map((key) => `${TARGETS[key].label} ${formatValue(key, values[key])}`).join(' · ')}</p>
                    ) : (
                      <Figures figures={others.map((key) => [TARGETS[key].label, formatValue(key, values[key])])} />
                    ))}
                  {unknown > 0 && <p className="muted spaced">{`${count(unknown, 'entry has', 'entries have')} no calories, so the total may be too low.`}</p>}
                  {estimates > 0 && <p className="muted spaced">{`Includes ${count(estimates, 'estimate')}.`}</p>}
                  {planned.length > 0 && <p className="muted spaced">{`Planned: ${formatValue('calories', plannedTotal.calories)}, ${planned.length - open.length} of ${count(planned.length, 'planned meal')} eaten.`}</p>}
                  {!Object.keys(data.targets).length && (
                    <p className="muted spaced">
                      <Link to="/food/goals">Set daily targets</Link> to see your progress.
                    </p>
                  )}
                </Card>
                <Card
                  title="Water"
                  aside={
                    <Link className="small-link" to="/food/water">
                      All water
                    </Link>
                  }
                >
                  {data.targets.water_ml ? <TargetMeter name="water_ml" value={values.water_ml} target={data.targets.water_ml} /> : <p className="big-value">{formatWater(values.water_ml ?? 0)}</p>}
                  {past && (
                    <div className="spaced">
                      <WaterButtons day={day} onAdded={remote.reload} />
                    </div>
                  )}
                </Card>
              </div>
              {past && favorites.length > 0 && (
                <Card title="Favorites">
                  <div className="actions">{favorites.map((food) => <span key={food.id}>{addButton({ label: plusLabel(food.name), className: 'button', ariaLabel: `Add ${food.name}` }, { food })}</span>)}</div>
                </Card>
              )}
              {!past && <p className="muted">This day has not come yet. Planned meals are shown here; add more in the planner.</p>}
              {byMeal(entries).map(({ meal, rows }) => {
                const waiting = open.filter((row) => row.meal_type === meal)
                if (!meal && !rows.length) return null
                return (
                  <Card
                    key={meal}
                    title={mealName(meal)}
                    aside={
                      <div className="actions">
                        {rows.length > 0 && <span className="muted">{formatValue('calories', totalOf(rows).calories)}</span>}
                        {past && meal && addButton({ label: 'Add', className: 'small-button', ariaLabel: `Add to ${mealName(meal)}` }, { meal })}
                      </div>
                    }
                  >
                    {rows.length + waiting.length ? (
                      <ul className="records">
                        {rows.map((row) => (
                          <EntryRow key={row.id} entry={row} onChanged={remote.reload} />
                        ))}
                        {waiting.map((row) => (
                          <PlannedRow key={row.id} planned={row} canEat={past} onChanged={remote.reload} />
                        ))}
                      </ul>
                    ) : (
                      !phone && <p className="muted">Nothing recorded.</p>
                    )}
                  </Card>
                )
              })}
            </>
          )
        }}
      </RemoteView>
    </div>
  )
}

export function EntryRow({ entry, before, onChanged }: { entry: Entry; before?: string; onChanged: () => void }) {
  const { api } = useFood()
  const today = useToday()
  const name = entry.name ?? 'Meal'
  return (
    <li>
      <PortionText row={entry} before={[before, entry.eaten_at?.slice(0, 5)].filter(Boolean).join(' · ')} />
      <RowActions name={name}>
        <ModalButton className="small-button" label="Edit" ariaLabel={`Edit ${name}`} title="Edit food">
          {(close) => (
            <EntryForm
              entry={entry}
              day={entry.eaten_on}
              today={today}
              onSave={async (input) => {
                await api.updateEntry(entry.id, input)
                close()
                onChanged()
              }}
            />
          )}
        </ModalButton>
        <ConfirmButton
          className="small-button"
          label="Delete"
          ariaLabel={`Delete ${name}`}
          title="Delete food"
          message={`${name} will be removed from your diary. This cannot be undone.`}
          onConfirm={async () => {
            await api.removeEntry(entry.id)
            onChanged()
          }}
        />
      </RowActions>
    </li>
  )
}

function PlannedRow({ planned, canEat, onChanged }: { planned: Planned; canEat: boolean; onChanged: () => void }) {
  return (
    <li>
      <PortionText row={planned} before="Planned" />
      {canEat && <EatButton planned={planned} onEaten={onChanged} />}
    </li>
  )
}

/** Copies a planned meal into the diary. */
export function EatButton({ planned, onEaten }: { planned: Planned; onEaten: () => void }) {
  const { api } = useFood()
  const { busy, failure, run } = useAction()
  return (
    <div className="actions">
      <Failure>{failure}</Failure>
      <button
        className="small-button"
        type="button"
        disabled={busy}
        aria-label={`I ate ${planned.name ?? 'this meal'}`}
        onClick={() =>
          run(async () => {
            await api.eat(planned)
            onEaten()
          })
        }
      >
        I ate this
      </button>
    </div>
  )
}
