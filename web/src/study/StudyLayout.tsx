import type { SupabaseClient } from '@supabase/supabase-js'
import { Timer as TimerIcon } from 'lucide-react'
import { useCallback, useEffect, useMemo } from 'react'
import { Link, Outlet, useLocation, useOutletContext } from 'react-router'
import { AccountModule, ClassicNote } from '../components/AccountModule'
import { RemoteView } from '../components/RemoteView'
import { Tabs } from '../components/Tabs'
import { PageHeader } from '../components/ui'
import { useRemote } from '../lib/useRemote'
import { createStudyApi, type StudyApi, type Timer } from './api'
import type { Library } from './shared'
import { clock, readTimer } from './timer'
import { useNow } from '../lib/useNow'

/** Four doors for seven pages; `also` names the pages that are reached from one of them. */
const TABS = [
  { to: '/study', label: 'Overview', also: ['/study/timer', '/study/sessions', '/study/analytics'] },
  { to: '/study/planner', label: 'Planner' },
  { to: '/study/exams', label: 'Exams' },
  { to: '/study/subjects', label: 'Subjects' },
]
export const STUDY_TIME = [
  { to: '/study/sessions', label: 'History' },
  { to: '/study/analytics', label: 'Reports' },
]

export function StudyLayout() {
  return (
    <AccountModule id="study" invitation="to plan sessions, use the timer and track subjects here.">
      {(client) => <Study client={client} />}
    </AccountModule>
  )
}

interface StudyContext {
  api: StudyApi
  library: Library
  /** Call after changing subjects, chapters or topics. */
  refreshLibrary: () => void
  timer: Timer | null
  refreshTimer: () => void
}
export const useStudy = () => useOutletContext<StudyContext>()

function Study({ client }: { client: SupabaseClient }) {
  const api = useMemo(() => createStudyApi(client), [client])
  const library = useRemote(
    useCallback(async (): Promise<Library> => {
      const [subjects, chapters, topics, weekStartsOn] = await Promise.all([api.subjects(), api.chapters(), api.topics(), api.weekStartsOn()])
      return { subjects, chapters, topics, weekStartsOn }
    }, [api]),
  )
  const timer = useRemote(useCallback(() => api.timer(), [api]))
  const { pathname } = useLocation()
  // The timer may have been changed on another device or in another tab.
  const refreshTimer = timer.reload
  useEffect(() => {
    window.addEventListener('focus', refreshTimer)
    return () => window.removeEventListener('focus', refreshTimer)
  }, [refreshTimer])

  // One message and one button when both fail.
  const both = {
    data: library.data && timer.data !== undefined ? { library: library.data, timer: timer.data } : undefined,
    error: library.error ?? timer.error,
    reload: () => {
      library.reload()
      timer.reload()
    },
  }

  return (
    <>
      <PageHeader title="Study" summary="Subjects, plans, focused time and exams." />
      <Tabs label="Study" tabs={TABS} />
      {timer.data && pathname !== '/study/timer' && <RunningTimer timer={timer.data} />}
      <RemoteView remote={both}>{(data) => <Outlet context={{ api, ...data, refreshLibrary: library.reload, refreshTimer } satisfies StudyContext} />}</RemoteView>
      <ClassicNote id="study" />
    </>
  )
}

function RunningTimer({ timer }: { timer: Timer }) {
  const now = useNow(timer.running_since !== null)
  const { elapsed, ended } = readTimer(timer, now)
  return (
    <p className="alert running">
      <TimerIcon aria-hidden="true" />
      <span>{`${timer.phase === 'focus' ? 'Focus' : 'Break'} ${ended ? 'finished' : timer.running_since ? clock(elapsed) : `paused at ${clock(elapsed)}`}`}</span>
      <Link to="/study/timer">Open timer</Link>
    </p>
  )
}
