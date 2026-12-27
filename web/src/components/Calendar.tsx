import type { ReactNode } from 'react'
import { formatDate, fromKey } from '../lib/format'
import { daysBetween } from '../lib/period'

/** Whole weeks as a grid. On a phone a month keeps its grid and a week becomes a list. */
export function Calendar({ from, to, month, today, renderDay }: { from: string; to: string; month?: string; today: string; renderDay: (day: string) => ReactNode }) {
  const days = daysBetween(from, to)
  return (
    <div className={month ? 'calendar month' : 'calendar week'}>
      {month &&
        days.slice(0, 7).map((day) => (
          <span key={day} className="weekday" aria-hidden="true">
            {formatDate(day, { weekday: 'short' })}
          </span>
        ))}
      {days.map((day) => (
        <section
          key={day}
          aria-label={formatDate(day, { weekday: 'long', day: 'numeric', month: 'long' })}
          className={['calendar-day', day === today && 'today', month && fromKey(day).getMonth() !== fromKey(month).getMonth() && 'outside'].filter(Boolean).join(' ')}
        >
          {renderDay(day)}
        </section>
      ))}
    </div>
  )
}
