import { Check } from 'lucide-react'
import { useCallback, useState } from 'react'
import { useNavigate } from 'react-router'
import { ConfirmButton, ModalButton } from '../components/Modal'
import { PeriodNav } from '../components/PeriodNav'
import { FoldCard, RowActions } from '../components/Phone'
import { RemoteView } from '../components/RemoteView'
import { Segments } from '../components/Tabs'
import { formatDate } from '../lib/format'
import { daysBetween, rangeOf } from '../lib/period'
import { useRemote } from '../lib/useRemote'
import { useToday } from '../lib/useToday'
import type { Planned } from './api'
import { EatButton } from './Diary'
import { useFood } from './FoodLayout'
import { PortionText, plusLabel } from './food-ui'
import { MealPlanForm, PlannedForm } from './forms'
import { formatValue, mealName, totalOf, byMeal } from './shared'

const VIEWS = { day: 'Day', week: 'Week' }

export function MealPlanner() {
  const { api, data } = useFood()
  const today = useToday()
  const navigate = useNavigate()
  const [view, setView] = useState<keyof typeof VIEWS>('week')
  const [day, setDay] = useState(today)
  const { from, to } = rangeOf(view, day, data.weekStartsOn)
  const remote = useRemote(useCallback(() => api.planned(from, to), [api, from, to]))
  return (
    <div className="stack">
      <div className="toolbar">
        <Segments label="View" options={VIEWS} value={view} onChange={setView} />
        {remote.data && remote.data.length > 0 && (
          <div className="push">
            <ModalButton label="Save as meal plan" title="Save as meal plan">
              {(close) => (
                <MealPlanForm
                  onSave={async ({ name, notes }) => {
                    const id = await api.saveDaysAsPlan(name, from, to)
                    if (notes) await api.updateMealPlan(id, { name, notes })
                    close()
                    await navigate(`/food/plans/${id}`)
                  }}
                />
              )}
            </ModalButton>
          </div>
        )}
      </div>
      <PeriodNav period={view} day={day} weekStartsOn={data.weekStartsOn} onChange={setDay} />
      <RemoteView remote={remote}>
        {(planned) => (
          <div className={view === 'week' ? 'planner-grid' : 'stack'}>
            {daysBetween(from, to).map((date) => {
              const rows = planned.filter((row) => row.planned_on === date)
              const title = formatDate(date, { weekday: 'long', day: 'numeric', month: 'short' })
              return (
                <FoldCard
                  key={date}
                  when={view === 'week' && date < today}
                  hint={rows.length ? `${rows.filter((row) => row.eaten_id).length} of ${rows.length} eaten` : 'Nothing planned'}
                  title={date === today ? `${title}, today` : title}
                  aside={
                    <ModalButton className="small-button" label={plusLabel('Add')} ariaLabel={`Plan a meal for ${title}`} title="Plan a meal">
                      {(close) => (
                        <PlannedForm
                          day={date}
                          onSave={async (input) => {
                            await api.addPlanned([input])
                            close()
                            remote.reload()
                          }}
                        />
                      )}
                    </ModalButton>
                  }
                >
                  {rows.length ? (
                    <>
                      <ul className="records">
                        {byMeal(rows).flatMap(({ rows: own }) => own.map((row) => <PlannerRow key={row.id} planned={row} canEat={date <= today} onChanged={remote.reload} />))}
                      </ul>
                      <p className="muted">{`Planned: ${formatValue('calories', totalOf(rows).calories)}`}</p>
                    </>
                  ) : (
                    <p className="muted">Nothing planned.</p>
                  )}
                </FoldCard>
              )
            })}
          </div>
        )}
      </RemoteView>
    </div>
  )
}

function PlannerRow({ planned, canEat, onChanged }: { planned: Planned; canEat: boolean; onChanged: () => void }) {
  const { api } = useFood()
  const name = planned.name ?? 'Meal'
  return (
    <li>
      <PortionText row={planned} before={mealName(planned.meal_type)} />
      <RowActions
        name={name}
        main={planned.eaten_id ? (
          <span className="eaten">
            <Check aria-hidden="true" />
            Eaten
          </span>
        ) : (
          canEat && <EatButton planned={planned} onEaten={onChanged} />
        )}
      >
        <ModalButton className="small-button" label="Edit" ariaLabel={`Edit ${name}`} title="Edit planned meal">
          {(close) => (
            <PlannedForm
              planned={planned}
              day={planned.planned_on}
              onSave={async (input) => {
                await api.updatePlanned(planned.id, input)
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
          title="Delete planned meal"
          message={planned.eaten_id ? `${name} will be removed from the planner. The diary entry stays.` : `${name} will be removed from the planner.`}
          onConfirm={async () => {
            await api.removePlanned(planned.id)
            onChanged()
          }}
        />
      </RowActions>
    </li>
  )
}
