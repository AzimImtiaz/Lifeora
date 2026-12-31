import type { ReactNode } from 'react'
import { addDays, formatDate } from '../lib/format'
import { useToday } from '../lib/useToday'

function dayTitle(day: string, today: string) {
  if (day === today) return 'Today'
  return day === addDays(today, -1) ? 'Yesterday' : formatDate(day, day.slice(0, 4) === today.slice(0, 4) ? { weekday: 'short', day: 'numeric', month: 'short' } : undefined)
}

/** Rows under their day, in the order they came. With `more` the last day may go on below, so it gets no total; neither does a single row. */
export function DayGroups<T>({ items, dayOf, totalOf, more = false, children }: { items: T[]; dayOf: (item: T) => string; totalOf: (items: T[]) => string; more?: boolean; children: (item: T) => ReactNode }) {
  const today = useToday()
  const days = [...Map.groupBy(items, dayOf)]
  return days.map(([day, own], index) => {
    const title = dayTitle(day, today)
    return (
      <section key={day} className="day-group" aria-label={title}>
        <h3>
          <time dateTime={day}>{title}</time>
          {own.length > 1 && !(more && index === days.length - 1) && <span className="muted">{totalOf(own)}</span>}
        </h3>
        <ul className="records">{own.map(children)}</ul>
      </section>
    )
  })
}
