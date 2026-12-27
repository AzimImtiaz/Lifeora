import { CalendarDays } from 'lucide-react'
import { useCallback } from 'react'
import { Link, useNavigate } from 'react-router'
import { ModalButton } from '../components/Modal'
import { RemoteView } from '../components/RemoteView'
import { Card, EmptyState } from '../components/ui'
import { useRemote } from '../lib/useRemote'
import { useFood } from './FoodLayout'
import { plusLabel } from './food-ui'
import { MealPlanForm } from './forms'
import { count, formatValue, totalOf } from './shared'

export function MealPlans() {
  const { api } = useFood()
  const navigate = useNavigate()
  const remote = useRemote(useCallback(() => api.mealPlans(), [api]))
  return (
    <div className="stack">
      <div className="toolbar">
        <p className="muted">Reusable plans of up to 7 days. Use one from any date to fill the planner.</p>
        <div className="push">
          <ModalButton className="button primary" label={plusLabel('New meal plan')} title="New meal plan">
            {(close) => (
              <MealPlanForm
                onSave={async (input) => {
                  const id = await api.addMealPlan(input)
                  close()
                  await navigate(`/food/plans/${id}`)
                }}
              />
            )}
          </ModalButton>
        </div>
      </div>
      <RemoteView remote={remote}>
        {(plans) =>
          plans.length ? (
            <div className="card-grid">
              {plans.map((plan) => {
                const days = new Set(plan.items.map((item) => item.day)).size
                const { calories } = totalOf(plan.items)
                return (
                  <Card key={plan.id} title={plan.name}>
                    <p className="muted">{plan.items.length ? `${count(plan.items.length, 'meal')} on ${count(days, 'day')}${calories === null ? '' : ` · ${formatValue('calories', calories / days)} a day`}` : 'No meals yet'}</p>
                    {plan.notes && <p>{plan.notes}</p>}
                    <div className="actions spaced">
                      <Link className="button" to={`/food/plans/${plan.id}`} aria-label={`Open ${plan.name}`}>
                        Open
                      </Link>
                    </div>
                  </Card>
                )
              })}
            </div>
          ) : (
            <EmptyState icon={CalendarDays} title="No meal plans yet">
              Make one here, or plan a week and save it as a meal plan.
            </EmptyState>
          )
        }
      </RemoteView>
    </div>
  )
}
