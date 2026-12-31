import { Download, ListTodo } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { useAsked } from '../components/Phone'
import { Segments } from '../components/Tabs'
import { Card, EmptyState } from '../components/ui'
import { downloadFile, toCsv } from '../lib/csv'
import { useToday } from '../lib/useToday'
import { NO_FILTERS, PRIORITIES, SHOWN, SORTS, STATUSES, belongs, matches, sortTasks, type Shown, type Sort } from './shared'
import { AddTaskButton, FilterBar, TaskList } from './task-ui'
import { useTasks } from './TasksLayout'

const PAGE = 50

export function TaskListPage() {
  const { data, filters, setFilters } = useTasks()
  const today = useToday()
  const [params, setParams] = useSearchParams()
  const adding = useAsked('add')
  const [sort, setSort] = useState<Sort>('due')
  const [limit, setLimit] = useState(PAGE)
  const asked = params.get('show') ?? ''
  const shown = (Object.hasOwn(SHOWN, asked) ? asked : 'all') as Shown
  const filtered = Object.values(filters).some(Boolean)
  const found = data.tasks.filter((task) => matches(task, filters, data.projects))
  const tasks = sortTasks(
    found.filter((task) => belongs(task, shown, today)),
    sort,
  )
  const labels = Object.fromEntries(Object.entries(SHOWN).map(([key, label]) => [key, `${label} (${found.filter((task) => belongs(task, key as Shown, today)).length})`])) as Record<Shown, string>

  const exportCsv = () => {
    const projects = new Map(data.projects.map((project) => [project.id, project.name]))
    downloadFile(
      `lifeora-tasks-${today}.csv`,
      toCsv([
        ['Title', 'Status', 'Priority', 'Project', 'Category', 'Tags', 'Start date', 'Due date', 'Completed on', 'Subtasks completed', 'Subtasks', 'Description'],
        ...tasks.map((task) => {
          const own = data.subtasks.filter((item) => item.task_id === task.id)
          return [
            task.title,
            STATUSES[task.status],
            PRIORITIES[task.priority],
            projects.get(task.project_id ?? '') ?? '',
            task.category ?? '',
            task.tags.join('; '),
            task.start_on ?? '',
            task.due_on ?? '',
            task.completed_on ?? '',
            own.filter((item) => item.done).length,
            own.length,
            task.notes,
          ]
        }),
      ]),
      'text/csv',
    )
  }

  return (
    <div className="stack">
      <div className="toolbar">
        <Segments
          label="Tasks shown"
          options={labels}
          value={shown}
          onChange={(next) => {
            setLimit(PAGE)
            setParams(next === 'all' ? {} : { show: next }, { replace: true })
          }}
        />
      </div>
      <FilterBar
        after={
          <div className="push">
            <AddTaskButton startOpen={adding} preset={{ project_id: filters.project && filters.project !== 'none' ? filters.project : null, due_on: shown === 'today' ? today : null }} />
          </div>
        }
      >
        <label>
          Sort by
          <select value={sort} onChange={(event) => setSort(event.target.value as Sort)}>
            {Object.entries(SORTS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {filtered && (
          <button className="button" type="button" onClick={() => setFilters(NO_FILTERS)}>
            Clear filters
          </button>
        )}
        <button className="button" type="button" onClick={exportCsv} disabled={!tasks.length}>
          <Download aria-hidden="true" />
          Export CSV
        </button>
      </FilterBar>
      {tasks.length ? (
        <Card title={shown === 'all' ? 'All tasks' : `${SHOWN[shown]} tasks`}>
          <TaskList tasks={tasks.slice(0, limit)} />
          {tasks.length > limit && (
            <button className="button" type="button" onClick={() => setLimit(limit + PAGE)}>
              Show more
            </button>
          )}
        </Card>
      ) : (
        <EmptyState icon={ListTodo} title={!data.tasks.length ? 'No tasks yet' : filtered ? 'No matching tasks' : 'Nothing here'}>
          {!data.tasks.length ? 'Add your first task to start planning.' : filtered ? 'Change or clear the filters.' : EMPTY[shown]}
        </EmptyState>
      )}
    </div>
  )
}

const EMPTY: Record<Shown, string> = {
  all: '',
  today: 'No task is due or starts today.',
  upcoming: 'No task is due or starts later.',
  overdue: 'Nothing is overdue.',
  done: 'Completed tasks appear here.',
}
