import { useState } from 'react'
import { Link } from 'react-router'
import { Form, Select } from '../components/form'
import { Card } from '../components/ui'
import { useAction } from '../lib/useAction'
import { attempt } from '../lib/useRemote'
import { useToday } from '../lib/useToday'
import { isNative } from '../native'
import { notificationState, setNotifications, type NotificationState } from './reminders'
import { remindersOf, reminderText } from './shared'
import { useTasks } from './TasksLayout'

const DAYS = [0, 1, 2, 3, 5, 7, 14, 30]
const STATES: Record<NotificationState, string> = {
  unsupported: 'This browser does not support notifications.',
  blocked: 'Notifications are blocked. Allow them for this site in your browser settings, then reload the page.',
  on: 'Notifications are on in this browser.',
  off: 'Notifications are off in this browser.',
}

export function RemindersPage() {
  const { api, userId, data, refresh } = useTasks()
  const today = useToday()
  const [saved, setSaved] = useState(false)
  const [state, setState] = useState(() => notificationState(userId))
  const { busy, run } = useAction()
  const { settings } = data
  const days = [...new Set([...DAYS, settings.remind_days_before])].sort((a, b) => a - b)
  const reminders = remindersOf(data.tasks, settings, today)
  return (
    <div className="stack narrow">
      <Card title="Reminders in LIFEORA">
        <p className="muted card-line">{`Tasks that need attention are counted in the menu and listed at the top of this section. Now: ${reminderText(reminders) || 'nothing'}.`}</p>
        <Form
          submitLabel="Save reminders"
          onSubmit={(v) => {
            setSaved(false)
            return attempt(async () => {
              await api.saveSettings({ remind_days_before: Number(v.days), remind_overdue: v.overdue === 'on' })
              setSaved(true)
              refresh()
            })
          }}
        >
          {() => (
            <>
              <Select label="Remind me of due dates" name="days" defaultValue={settings.remind_days_before}>
                {days.map((day) => (
                  <option key={day} value={day}>
                    {day === 0 ? 'On the day' : `From ${day} ${day === 1 ? 'day' : 'days'} before`}
                  </option>
                ))}
              </Select>
              <div className="check-list">
                <label>
                  <input type="checkbox" name="overdue" defaultChecked={settings.remind_overdue} />
                  Keep reminding me of overdue tasks
                </label>
              </div>
            </>
          )}
        </Form>
        {saved && (
          <p className="notice" role="status">
            Reminders saved.
          </p>
        )}
      </Card>
      {isNative() ? (
        <Card title="Notification">
          <p className="muted card-line">The daily reminder can count your tasks every day at a time you choose.</p>
          <Link className="button" to="/settings/daily-reminder">
            Open Daily reminder
          </Link>
        </Card>
      ) : (
      <Card title="Browser notifications">
        <p className="card-line" role="status">
          {STATES[state]}
        </p>
        <p className="muted card-line">At most one a day, with the number of tasks and no titles. It arrives only while LIFEORA is open in this browser.</p>
        {(state === 'on' || state === 'off') && (
          <button className="button" type="button" disabled={busy} onClick={() => run(async () => setState(await setNotifications(userId, state === 'off')))}>
            {state === 'on' ? 'Turn off notifications' : 'Turn on notifications'}
          </button>
        )}
      </Card>
      )}
    </div>
  )
}
