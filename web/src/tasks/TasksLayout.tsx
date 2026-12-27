import type { SupabaseClient } from '@supabase/supabase-js'
import { useCallback, useMemo, useState } from 'react'
import { BellRing } from 'lucide-react'
import { Link, Outlet, useOutletContext } from 'react-router'
import { useAuth } from '../auth/context'
import { AccountModule, ClassicNote } from '../components/AccountModule'
import { RemoteView } from '../components/RemoteView'
import { Tabs } from '../components/Tabs'
import { PageHeader } from '../components/ui'
import { useRemote } from '../lib/useRemote'
import { useToday } from '../lib/useToday'
import { createTasksApi, type TasksApi } from './api'
import { announceTaskChange } from './reminders'
import { NO_FILTERS, remindersOf, reminderText, type Filters, type TaskData } from './shared'

const TABS = [
  { to: '/tasks', label: 'List' },
  { to: '/tasks/board', label: 'Board' },
  { to: '/tasks/calendar', label: 'Calendar' },
  { to: '/tasks/projects', label: 'Projects' },
  { to: '/tasks/reports', label: 'Reports' },
  { to: '/tasks/reminders', label: 'Reminders' },
]

export function TasksLayout() {
  const auth = useAuth()
  return (
    <AccountModule id="tasks" invitation="to add tasks, plan projects and get reminders here.">
      {(client) => <Tasks client={client} userId={auth.status === 'signedIn' ? auth.user.id : ''} />}
    </AccountModule>
  )
}

interface TasksContext {
  api: TasksApi
  userId: string
  data: TaskData
  /** Call after every change. */
  refresh: () => void
  /** Newer data is loading, so a new entry may not be here yet. */
  pending: boolean
  /** Kept while moving between the list, board and calendar. */
  filters: Filters
  setFilters: (filters: Filters) => void
}
export const useTasks = () => useOutletContext<TasksContext>()

function Tasks({ client, userId }: { client: SupabaseClient; userId: string }) {
  const api = useMemo(() => createTasksApi(client, userId), [client, userId])
  const [filters, setFilters] = useState(NO_FILTERS)
  const remote = useRemote(
    useCallback(async (): Promise<TaskData> => {
      const [tasks, subtasks, projects, milestones, { week_starts_on, ...settings }] = await Promise.all([api.tasks(), api.subtasks(), api.projects(), api.milestones(), api.settings()])
      return { tasks, subtasks, projects, milestones, settings, weekStartsOn: week_starts_on }
    }, [api]),
  )
  const refresh = () => {
    remote.reload()
    announceTaskChange()
  }
  return (
    <>
      <PageHeader title="Tasks" summary="Tasks, projects and deadlines." />
      <Tabs label="Tasks" tabs={TABS} />
      <RemoteView remote={remote}>
        {(data) => (
          <>
            <Reminder data={data} />
            <Outlet context={{ api, userId, data, refresh, pending: remote.pending ?? false, filters, setFilters } satisfies TasksContext} />
          </>
        )}
      </RemoteView>
      <ClassicNote id="tasks" />
    </>
  )
}

function Reminder({ data }: { data: TaskData }) {
  const reminders = remindersOf(data.tasks, data.settings, useToday())
  if (!reminders.total) return null
  const show = reminders.overdue ? 'overdue' : reminders.today ? 'today' : 'upcoming'
  return (
    <p className="alert running">
      <BellRing aria-hidden="true" />
      <span>{reminderText(reminders)}</span>
      <Link to={`/tasks?show=${show}`}>View</Link>
    </p>
  )
}
