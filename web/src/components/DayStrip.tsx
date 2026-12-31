import { addDays, formatDate } from '../lib/format'

/** The last seven days, or the week that ends on an older or later day. A dot marks days that have entries. */
export const lastOf = (day: string, today: string) => (day <= today && day > addDays(today, -7) ? today : day)

export function DayStrip({ day, today, marked, onChange }: { day: string; today: string; marked?: Set<string>; onChange: (day: string) => void }) {
  const last = lastOf(day, today)
  return (
    <div className="day-strip" role="group" aria-label="Day">
      {[6, 5, 4, 3, 2, 1, 0].map((back) => {
        const date = addDays(last, -back)
        const has = marked?.has(date)
        return (
          <button key={date} type="button" aria-pressed={date === day} aria-label={`${formatDate(date, { weekday: 'long', day: 'numeric', month: 'long' })}${has ? ', has entries' : ''}`} onClick={() => onChange(date)}>
            <span>{date === today ? 'Today' : formatDate(date, { weekday: 'short' })}</span>
            <strong>{Number(date.slice(8))}</strong>
            <i className={has ? 'on' : undefined} />
          </button>
        )
      })}
    </div>
  )
}
