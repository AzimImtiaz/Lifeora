import type { SupabaseClient } from '@supabase/supabase-js'
import { SearchX } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useAuth } from '../auth/context'
import { RemoteView } from '../components/RemoteView'
import { Card, EmptyState, PageHeader } from '../components/ui'
import { all } from '../lib/database'
import { formatDate } from '../lib/format'
import { useRemote } from '../lib/useRemote'
import { useSections } from '../sections'

interface Found {
  kind: string
  id: string
  parent: string | null
  title: string
  detail: string | null
  day: string | null
}
const PLACES: { title: string; kinds: Record<string, { label: string; to: (item: Found) => string }> }[] = [
  { title: 'Tasks', kinds: { task: { label: 'Task', to: ({ id }) => `/tasks/item/${id}` }, project: { label: 'Project', to: ({ id }) => `/tasks/projects/${id}` } } },
  {
    title: 'Study',
    kinds: {
      subject: { label: 'Subject', to: ({ id }) => `/study/subjects/${id}` },
      chapter: { label: 'Chapter', to: ({ parent }) => `/study/subjects/${parent}` },
      exam: { label: 'Exam', to: () => '/study/exams' },
      assignment: { label: 'Assignment', to: () => '/study/exams' },
    },
  },
  {
    title: 'Money',
    kinds: {
      transaction: { label: 'Transaction', to: ({ title, day }) => `/money/transactions?${new URLSearchParams({ search: title === 'No category' ? '' : title, from: day ?? '', to: day ?? '' })}` },
      recurring: { label: 'Recurring', to: () => '/money/recurring' },
      savings: { label: 'Savings goal', to: () => '/money/savings' },
      debt: { label: 'Debt', to: () => '/money/debts' },
    },
  },
  { title: 'Tuition', kinds: { student: { label: 'Student', to: ({ id }) => `/tuition/students/${id}` } } },
  {
    title: 'Fitness',
    kinds: {
      workout: { label: 'Workout', to: ({ id }) => `/fitness/workouts/${id}` },
      workout_plan: { label: 'Workout plan', to: ({ id }) => `/fitness/plans/${id}` },
      exercise: { label: 'Exercise', to: ({ id }) => `/fitness/exercises/${id}` },
    },
  },
  {
    title: 'Food',
    kinds: {
      food: { label: 'Food', to: () => '/food/foods' },
      meal: { label: 'Meal', to: ({ day }) => `/food?day=${day}` },
      meal_plan: { label: 'Meal plan', to: ({ id }) => `/food/plans/${id}` },
    },
  },
  { title: 'Trackers', kinds: { tracker: { label: 'Tracker', to: ({ id }) => `/trackers/${id}` }, record: { label: 'Record', to: ({ parent }) => `/trackers/${parent}` } } },
]
const STATES: Record<string, string> = { todo: 'Open', not_started: 'Not started', in_progress: 'In progress', done: 'Done', active: 'Active', paused: 'Paused', archived: 'Archived' }

export function SearchPage() {
  const auth = useAuth()
  return auth.status === 'signedIn' ? <Search key={auth.user.id} client={auth.client} /> : null
}

function Search({ client }: { client: SupabaseClient }) {
  const [params, setParams] = useSearchParams()
  const words = params.get('q') ?? ''
  const [typed, setTyped] = useState(words)
  const shown = useSections()
  const places = PLACES.filter(({ title }) => shown(title.toLowerCase()))
  useEffect(() => {
    if (typed.trim() === words) return
    const timer = setTimeout(() => setParams(typed.trim() ? { q: typed.trim() } : {}, { replace: true }), 300)
    return () => clearTimeout(timer)
  }, [typed, words, setParams])
  const remote = useRemote(useCallback(async () => (words.length < 2 ? [] : all<Found>((from, to) => client.rpc('search_everything', { words }).range(from, to))), [client, words]))
  return (
    <>
      <PageHeader title="Search" summary="Find anything in your account." />
      <div className="stack">
        <form className="toolbar" role="search" onSubmit={(event) => event.preventDefault()}>
          <label className="wide-field">
            Words to look for
            <input type="search" autoFocus value={typed} maxLength={100} onChange={(event) => setTyped(event.target.value)} />
          </label>
        </form>
        {words.length < 2 ? (
          <p className="muted">{`Type at least 2 letters. Tasks, subjects, transactions, ${shown('fitness') ? 'workouts, ' : ''}${shown('food') ? 'meals, ' : ''}${shown('trackers') ? 'trackers, ' : ''}${shown('tuition') ? 'students ' : ''}and their notes are searched.`}</p>
        ) : (
          <RemoteView remote={remote}>
            {(found) =>
              places.some(({ kinds }) => found.some((item) => kinds[item.kind])) ? (
                <>
                  {places.map(({ title, kinds }) => {
                    const items = found.filter((item) => kinds[item.kind])
                    if (!items.length) return null
                    return (
                      <Card key={title} title={title}>
                        <ul className="records">
                          {items.map((item) => (
                            <li key={`${item.kind} ${item.id}`}>
                              <div>
                                <strong>
                                  <Link className="plain-link" to={kinds[item.kind]?.to(item) ?? '/'}>
                                    {item.title}
                                  </Link>
                                </strong>
                                <span>{[kinds[item.kind]?.label, item.detail && (STATES[item.detail] ?? item.detail), item.day && formatDate(item.day)].filter(Boolean).join(' · ')}</span>
                              </div>
                            </li>
                          ))}
                        </ul>
                      </Card>
                    )
                  })}
                  <p className="muted">At most 8 results of each kind are shown.</p>
                </>
              ) : (
                <EmptyState icon={SearchX} title="Nothing found">
                  Try fewer or other words.
                </EmptyState>
              )
            }
          </RemoteView>
        )}
      </div>
    </>
  )
}
