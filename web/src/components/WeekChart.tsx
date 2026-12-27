import { formatDate } from '../lib/format'
import { BarChart } from './BarChart'

export interface DayScore {
  date: string
  /** null when nothing was saved that day. */
  score: number | null
}

export function WeekChart({ days }: { days: DayScore[] }) {
  const today = days.at(-1)?.date
  const words = (score: number | null) => (score === null ? 'No entry' : `${score}%`)
  return (
    <>
      <BarChart
        max={100}
        highlight={today}
        bars={days.map(({ date, score }) => ({ key: date, value: score, text: words(score), label: date === today ? 'Today' : formatDate(date, { weekday: 'short' }) }))}
      />
      <div className="sr-only">
        <table>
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
      </div>
    </>
  )
}
