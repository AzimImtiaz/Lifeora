import { useCallback } from 'react'
import { useSearchParams } from 'react-router'
import { RemoteView } from '../components/RemoteView'
import { Card } from '../components/ui'
import { addDays, formatDate, isDateKey } from '../lib/format'
import { useRemote } from '../lib/useRemote'
import { useToday } from '../lib/useToday'
import { ClassList } from './ClassList'
import { useTuition } from './TuitionLayout'

export function AttendancePage() {
  const api = useTuition()
  const today = useToday()
  const [params, setParams] = useSearchParams()
  const asked = params.get('day')
  const day = isDateKey(asked) ? asked : today
  const go = (next: string) => isDateKey(next) && setParams({ day: next }, { replace: true })
  const remote = useRemote(
    useCallback(async () => {
      const [students, schedules] = await Promise.all([api.students(), api.schedules()])
      return { students, schedules }
    }, [api]),
  )
  // The last seven days, or the week that ends on an older or later day.
  const last = day <= today && day > addDays(today, -7) ? today : day
  const marked = useRemote(useCallback(() => api.daysMarked(addDays(last, -6), last), [api, last]))
  const week = [6, 5, 4, 3, 2, 1, 0].map((back) => addDays(last, -back))
  return (
    <div className="stack">
      <div className="day-strip" role="group" aria-label="Day">
        {week.map((date) => {
          const has = marked.data?.has(date)
          return (
            <button key={date} type="button" aria-pressed={date === day} aria-label={`${formatDate(date, { weekday: 'long', day: 'numeric', month: 'long' })}${has ? ', has entries' : ''}`} onClick={() => go(date)}>
              <span>{date === today ? 'Today' : formatDate(date, { weekday: 'short' })}</span>
              <strong>{Number(date.slice(8))}</strong>
              <i className={has ? 'on' : undefined} />
            </button>
          )
        })}
      </div>
      <div className="toolbar">
        <label>
          Another day
          <input type="date" value={day} onChange={(event) => go(event.target.value)} />
        </label>
        {day !== today && (
          <button className="button" type="button" onClick={() => go(today)}>
            Today
          </button>
        )}
      </div>
      <RemoteView remote={remote}>
        {({ students, schedules }) => (
          <Card title={formatDate(day, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}>
            <ClassList key={day} day={day} students={students} schedules={schedules} onChange={marked.reload} />
          </Card>
        )}
      </RemoteView>
    </div>
  )
}
