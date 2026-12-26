import { ChevronLeft, ChevronRight } from 'lucide-react'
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
  return (
    <div className="stack">
      <div className="toolbar">
        <button className="button" type="button" onClick={() => go(addDays(day, -1))} aria-label="Previous day">
          <ChevronLeft aria-hidden="true" />
        </button>
        <label>
          Day
          <input type="date" value={day} onChange={(event) => go(event.target.value)} />
        </label>
        <button className="button" type="button" onClick={() => go(addDays(day, 1))} aria-label="Next day">
          <ChevronRight aria-hidden="true" />
        </button>
        {day !== today && (
          <button className="button" type="button" onClick={() => go(today)}>
            Today
          </button>
        )}
      </div>
      <RemoteView remote={remote}>
        {({ students, schedules }) => (
          <Card title={formatDate(day, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}>
            <ClassList key={day} day={day} students={students} schedules={schedules} allowExtra />
          </Card>
        )}
      </RemoteView>
    </div>
  )
}
