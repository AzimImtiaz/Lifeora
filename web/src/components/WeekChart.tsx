import { formatDate } from '../lib/format'

export interface DayScore {
  date: string
  /** null when nothing was saved that day. */
  score: number | null
}

export function WeekChart({ days }: { days: DayScore[] }) {
  const last = days.length - 1
  const words = (score: number | null) => (score === null ? 'No entry' : `${score}%`)
  return (
    <>
      <div className="week-chart" aria-hidden="true">
        {days.map(({ date, score }, index) => (
          <div className="week-day" key={date}>
            <div className="week-plot">
              <span className="week-tip">{`${formatDate(date, { day: 'numeric', month: 'short' })}: ${words(score)}`}</span>
              {score !== null && index === last && <span className="week-value">{score}%</span>}
              <div className={index === last ? 'week-bar today' : 'week-bar'} style={{ height: `${score ?? 0}%` }} />
            </div>
            <span className="week-label">{index === last ? 'Today' : formatDate(date, { weekday: 'short' })}</span>
          </div>
        ))}
      </div>
      <table className="sr-only">
        <caption>Daily score, last 7 days</caption>
        <tbody>
          {days.map(({ date, score }) => (
            <tr key={date}>
              <th scope="row">{formatDate(date)}</th>
              <td>{words(score)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}
