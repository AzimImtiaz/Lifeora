import { ChevronLeft, ChevronRight } from 'lucide-react'
import { rangeOf, titleOf, type Period } from '../lib/period'
import { useToday } from '../lib/useToday'

/** Previous, title, next, and a way back to today. */
export function PeriodNav({ period, day, weekStartsOn, onChange }: { period: Period; day: string; weekStartsOn: number; onChange: (day: string) => void }) {
  const today = useToday()
  const range = rangeOf(period, day, weekStartsOn)
  return (
    <div className="period-head">
      <button className="button" type="button" onClick={() => onChange(rangeOf(period, day, weekStartsOn, -1).from)} aria-label={`Previous ${period}`}>
        <ChevronLeft aria-hidden="true" />
      </button>
      <h2 aria-live="polite">{titleOf(period, range)}</h2>
      <button className="button" type="button" onClick={() => onChange(rangeOf(period, day, weekStartsOn, 1).from)} aria-label={`Next ${period}`}>
        <ChevronRight aria-hidden="true" />
      </button>
      {(today < range.from || today > range.to) && (
        <button className="button" type="button" onClick={() => onChange(today)}>
          Today
        </button>
      )}
    </div>
  )
}
