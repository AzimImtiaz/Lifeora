import { useCallback, useEffect } from 'react'
import { useAuth } from '../auth/context'
import { addDays } from '../lib/format'
import { readStorage, writeStorage } from '../lib/storage'
import { useRemote } from '../lib/useRemote'
import { useToday } from '../lib/useToday'
import { createTasksApi } from './api'
import { remindersOf, reminderText, type Reminders } from './shared'

const CHANGED = 'syntra-tasks-changed'
/** Holds the id of the user who turned notifications on in this browser. */
const ENABLED = 'syntra-task-notifications'
const LAST = 'syntra-task-notified'

/** Tells the navigation to count again after a task or a reminder setting was saved. */
export const announceTaskChange = () => window.dispatchEvent(new Event(CHANGED))

export type NotificationState = 'unsupported' | 'blocked' | 'on' | 'off'
export function notificationState(userId: string): NotificationState {
  if (!('Notification' in window)) return 'unsupported'
  if (Notification.permission === 'denied') return 'blocked'
  return Notification.permission === 'granted' && readStorage(ENABLED) === userId ? 'on' : 'off'
}
export async function setNotifications(userId: string, on: boolean): Promise<NotificationState> {
  if (on && 'Notification' in window && Notification.permission === 'default') await Notification.requestPermission()
  writeStorage(ENABLED, on ? userId : '')
  announceTaskChange()
  return notificationState(userId)
}

/** At most one a day in each browser. It gives numbers only, as it may show on a locked screen. */
function notify(userId: string, today: string, reminders: Reminders) {
  const mark = `${userId} ${today}`
  if (!reminders.total || notificationState(userId) !== 'on' || readStorage(LAST) === mark) return
  try {
    const notification = new Notification('LIFEORA tasks', { body: reminderText(reminders), tag: 'syntra-tasks' })
    notification.onclick = () => window.focus()
    writeStorage(LAST, mark)
  } catch {
    // Some phone browsers only allow notifications from installed apps. The reminders in LIFEORA still show.
  }
}

/** Counts the tasks that need attention, on every page. Nothing is shown when it cannot be read. */
export function useTaskReminders(): Reminders | null {
  const auth = useAuth()
  const today = useToday()
  const client = auth.status === 'signedIn' ? auth.client : null
  const userId = auth.status === 'signedIn' ? auth.user.id : ''
  const { data, reload } = useRemote(
    useCallback(async () => {
      if (!client) return null
      const api = createTasksApi(client, userId)
      const settings = await api.settings()
      return remindersOf(await api.due(addDays(today, settings.remind_days_before)), settings, today)
    }, [client, userId, today]),
  )
  useEffect(() => {
    window.addEventListener(CHANGED, reload)
    window.addEventListener('focus', reload)
    return () => {
      window.removeEventListener(CHANGED, reload)
      window.removeEventListener('focus', reload)
    }
  }, [reload])
  useEffect(() => {
    if (data) notify(userId, today, data)
  }, [data, userId, today])
  return data ?? null
}
