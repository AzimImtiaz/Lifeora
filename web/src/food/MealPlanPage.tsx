import { CalendarDays } from 'lucide-react'
import { useCallback, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { Field, Form } from '../components/form'
import { ConfirmButton, ModalButton } from '../components/Modal'
import { RemoteView } from '../components/RemoteView'
import { BackLink, Card, EmptyState } from '../components/ui'
import { addDays, formatDate } from '../lib/format'
import { attempt, useRemote } from '../lib/useRemote'
import { useToday } from '../lib/useToday'
import type { MealPlan, PlanItem } from './api'
import { useFood } from './FoodLayout'
import { PortionText, byMeal, plusLabel } from './food-ui'
import { MealPlanForm, PlanItemForm } from './forms'
import { count, formatValue, mealName, toPlanned, totalOf } from './shared'

export function MealPlanPage() {
  const { api } = useFood()
  const { planId } = useParams()
  const remote = useRemote(useCallback(() => api.mealPlans(), [api]))
  return (
    <div className="stack">
      <BackLink to="/food/plans">All meal plans</BackLink>
      <RemoteView remote={remote}>
        {(plans) => {
          const plan = plans.find((item) => item.id === planId)
          return plan ? (
            <PlanDays plan={plan} onChanged={remote.reload} />
          ) : (
            <EmptyState icon={CalendarDays} title="Meal plan not found">
              It may have been deleted.
            </EmptyState>
          )
        }}
      </RemoteView>
    </div>
  )
}

function PlanDays({ plan, onChanged }: { plan: MealPlan; onChanged: () => void }) {
  const { api } = useFood()
  const today = useToday()
  const navigate = useNavigate()
  const [used, setUsed] = useState<string>()
  return (
    <>
      <div className="toolbar">
        <h2>{plan.name}</h2>
        <div className="actions push">
          {plan.items.length > 0 && (
            <ModalButton className="button primary" label="Use this plan" title="Use this plan">
              {(close) => (
                <Form
                  submitLabel="Add to planner"
                  validate={(v) => ({ start: v.start ? undefined : 'Choose a date.' })}
                  onSubmit={(v) =>
                    attempt(async () => {
                      const start = v.start ?? today
                      await api.addPlanned(plan.items.map((item) => toPlanned(item, addDays(start, item.day - 1))))
                      close()
                      setUsed(`${count(plan.items.length, 'meal')} added to the planner from ${formatDate(start)}.`)
                    })
                  }
                >
                  {(errors) => <Field label="Day 1 is on" name="start" type="date" defaultValue={today} error={errors.start} hint="Meals already planned stay as they are." />}
                </Form>
              )}
            </ModalButton>
          )}
          <ModalButton label="Edit" title="Edit meal plan">
            {(close) => (
              <MealPlanForm
                plan={plan}
                onSave={async (input) => {
                  await api.updateMealPlan(plan.id, input)
                  close()
                  onChanged()
                }}
              />
            )}
          </ModalButton>
          <ConfirmButton
            className="button danger"
            label="Delete"
            title="Delete meal plan"
            message={`${plan.name} will be deleted. Meals already in the planner stay.`}
            onConfirm={async () => {
              await api.removeMealPlan(plan.id)
              await navigate('/food/plans')
            }}
          />
        </div>
      </div>
      {used && <p role="status">{used}</p>}
      {plan.notes && <p className="muted">{plan.notes}</p>}
      <div className="planner-grid">
        {[1, 2, 3, 4, 5, 6, 7].map((day) => {
          const rows = plan.items.filter((item) => item.day === day)
          return (
            <Card
              key={day}
              title={`Day ${day}`}
              aside={
                <ModalButton className="small-button" label={plusLabel('Add')} ariaLabel={`Add a meal to day ${day}`} title="Add a meal">
                  {(close) => (
                    <PlanItemForm
                      day={day}
                      onSave={async (input) => {
                        await api.addPlanItem(plan.id, input)
                        close()
                        onChanged()
                      }}
                    />
                  )}
                </ModalButton>
              }
            >
              {rows.length ? (
                <>
                  <ul className="records">{byMeal(rows).flatMap((group) => group.rows.map((item) => <ItemRow key={item.id} item={item} onChanged={onChanged} />))}</ul>
                  <p className="muted">{formatValue('calories', totalOf(rows).calories)}</p>
                </>
              ) : (
                <p className="muted">No meals.</p>
              )}
            </Card>
          )
        })}
      </div>
    </>
  )
}

function ItemRow({ item, onChanged }: { item: PlanItem; onChanged: () => void }) {
  const { api } = useFood()
  const name = item.name ?? 'Meal'
  return (
    <li>
      <PortionText row={item} before={mealName(item.meal_type)} />
      <div className="actions">
        <ModalButton className="small-button" label="Edit" ariaLabel={`Edit ${name}`} title="Edit meal">
          {(close) => (
            <PlanItemForm
              item={item}
              day={item.day}
              onSave={async (input) => {
                await api.updatePlanItem(item.id, input)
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
          title="Delete meal"
          message={`${name} will be removed from this meal plan.`}
          onConfirm={async () => {
            await api.removePlanItem(item.id)
            onChanged()
          }}
        />
      </div>
    </li>
  )
}
