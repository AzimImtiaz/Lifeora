import { Plus } from 'lucide-react'
import type { ReactNode } from 'react'
import { ModalButton } from '../components/Modal'
import { Failure, Meter } from '../components/ui'
import { useAction } from '../lib/useAction'
import { useToday } from '../lib/useToday'
import type { MealType, Portion, TargetKey } from './api'
import { useFood } from './FoodLayout'
import { WaterForm } from './forms'
import { MEAL_KEYS, TARGETS, currentTime, describe, formatValue, formatWater } from './shared'

export const plusLabel = (text: string) => (
  <>
    <Plus aria-hidden="true" />
    {text}
  </>
)

export function PortionText({ row, before }: { row: Portion; before?: string }) {
  return (
    <div>
      <strong>
        {row.name ?? 'Meal'}
        {row.estimated && (
          <>
            {' '}
            <span className="tag">Estimate</span>
          </>
        )}
      </strong>
      <span>{[before, describe(row)].filter(Boolean).join(' · ')}</span>
      {row.notes && <span>{row.notes}</span>}
    </div>
  )
}

/** How much of a daily target was reached, without judging whether more or less is better. */
export function TargetMeter({ name, value, target }: { name: TargetKey; value: number | null; target: number }) {
  const amount = value ?? 0
  const left = target - amount
  const rest = left > 0 ? `${formatValue(name, left)} left` : left < 0 ? `${formatValue(name, -left)} above` : 'reached'
  return <Meter label={TARGETS[name].label} value={`${formatValue(name, amount)} of ${formatValue(name, target)}, ${rest}`} percent={Math.min(100, Math.round((amount / target) * 100))} />
}

/** Splits rows by meal, in the order of a day. Rows without a meal come last. */
export const byMeal = <T extends { meal_type: MealType | null }>(rows: T[]) => [...MEAL_KEYS, null].map((meal) => ({ meal, rows: rows.filter((row) => row.meal_type === meal) }))

export function WaterButtons({ day, onAdded, children }: { day: string; onAdded: () => void; children?: ReactNode }) {
  const { api, data } = useFood()
  const today = useToday()
  const { busy, failure, run } = useAction()
  return (
    <>
      <div className="actions">
        {data.waterSizes.map((size) => (
          <button
            key={size}
            className="button"
            type="button"
            disabled={busy}
            aria-label={`Add ${formatWater(size)} of water`}
            onClick={() =>
              run(async () => {
                await api.addWater({ drunk_on: day, drunk_at: currentTime(day, today), amount_ml: size })
                onAdded()
              })
            }
          >
            {plusLabel(formatWater(size))}
          </button>
        ))}
        <ModalButton label="Other amount" title="Add water">
          {(close) => (
            <WaterForm
              day={day}
              today={today}
              onSave={async (input) => {
                await api.addWater(input)
                close()
                onAdded()
              }}
            />
          )}
        </ModalButton>
        {children}
      </div>
      <Failure>{failure}</Failure>
    </>
  )
}
