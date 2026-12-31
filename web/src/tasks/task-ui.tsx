import { Check, Plus } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Filters, RowActions } from '../components/Phone'
import { ConfirmButton, ModalButton } from '../components/Modal'
import { useAction } from '../lib/useAction'
import { useToday } from '../lib/useToday'
import type { Priority, Task, TaskInput, TaskStatus } from './api'
import { TaskForm } from './forms'
import { PRIORITIES, STATUSES, categoriesOf, dueText, isOverdue, statusChange, tagsOf } from './shared'
import { useTasks } from './TasksLayout'

export const taskPath = (id: string) => `/tasks/item/${id}`

export function Failure({ children }: { children?: string }) {
  return children ? (
    <p className="error" role="alert">
      {children}
    </p>
  ) : null
}

export function PriorityTag({ priority }: { priority: Priority }) {
  return <span className={`tag ${priority}`}>{PRIORITIES[priority]}</span>
}

export function AddTaskButton({ preset, className = 'button primary', label, ariaLabel, startOpen }: { preset?: Partial<TaskInput>; className?: string; label?: ReactNode; ariaLabel?: string; startOpen?: boolean }) {
  const { api, data, refresh } = useTasks()
  const today = useToday()
  return (
    <ModalButton
      className={className}
      ariaLabel={ariaLabel}
      startOpen={startOpen}
      title="Add task"
      label={
        label ?? (
          <>
            <Plus aria-hidden="true" />
            Add task
          </>
        )
      }
    >
      {(close) => (
        <TaskForm
          data={data}
          today={today}
          preset={preset}
          onSave={async (input) => {
            await api.addTask(input)
            close()
            refresh()
          }}
        />
      )}
    </ModalButton>
  )
}

export function EditTaskButton({ task, className = 'small-button' }: { task: Task; className?: string }) {
  const { api, data, refresh } = useTasks()
  const today = useToday()
  return (
    <ModalButton className={className} label="Edit" ariaLabel={`Edit task: ${task.title}`} title="Edit task">
      {(close) => (
        <TaskForm
          task={task}
          data={data}
          today={today}
          onSave={async (input) => {
            await api.updateTask(task.id, input)
            close()
            refresh()
          }}
        />
      )}
    </ModalButton>
  )
}

export function DeleteTaskButton({ task, className = 'small-button', onDeleted }: { task: Task; className?: string; onDeleted?: () => void }) {
  const { api, refresh } = useTasks()
  return (
    <ConfirmButton
      className={className}
      label="Delete"
      ariaLabel={`Delete task: ${task.title}`}
      title="Delete task"
      message={`${task.title} and its subtasks and attached files will be deleted. This cannot be undone.`}
      onConfirm={async () => {
        await api.removeTask(task.id)
        onDeleted?.()
        refresh()
      }}
    />
  )
}

export function StatusSelect({ task, disabled, onChange }: { task: Task; disabled: boolean; onChange: (status: TaskStatus) => void }) {
  return (
    <select className={`status-select ${task.status}`} aria-label={`Status of ${task.title}`} value={task.status} disabled={disabled} onChange={(event) => onChange(event.target.value as TaskStatus)}>
      {Object.entries(STATUSES).map(([status, label]) => (
        <option key={status} value={status}>
          {label}
        </option>
      ))}
    </select>
  )
}

/** The project, category, tags and subtask count, for one line under a title. */
export function useTaskDetails() {
  const { projects, subtasks } = useTasks().data
  return (task: Task) => {
    const own = subtasks.filter((item) => item.task_id === task.id)
    return [
      projects.find((project) => project.id === task.project_id)?.name,
      task.category,
      ...task.tags.map((tag) => `#${tag}`),
      own.length > 0 && `${own.filter((item) => item.done).length} of ${own.length} subtasks`,
    ].filter(Boolean)
  }
}

export function TaskList({ tasks }: { tasks: Task[] }) {
  const { api, refresh } = useTasks()
  const today = useToday()
  const details = useTaskDetails()
  const { busy, failure, run } = useAction()
  return (
    <>
      <Failure>{failure}</Failure>
      <ul className="records">
        {tasks.map((task) => (
          <li key={task.id} className={task.status === 'done' ? 'finished' : undefined}>
            <button
              className="check"
              type="button"
              aria-pressed={task.status === 'done'}
              aria-label={`Completed: ${task.title}`}
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await api.updateTask(task.id, statusChange(task.status === 'done' ? 'todo' : 'done', today))
                  refresh()
                })
              }
            >
              <Check aria-hidden="true" />
            </button>
            <div>
              <strong>
                <Link className="plain-link" to={taskPath(task.id)}>
                  {task.title}
                </Link>
              </strong>
              <span className={isOverdue(task, today) ? 'status-text late' : 'status-text'}>{dueText(task, today)}</span>
              {details(task).length > 0 && <span>{details(task).join(' · ')}</span>}
            </div>
            {task.status === 'in_progress' && <span className="tag">In Progress</span>}
            <PriorityTag priority={task.priority} />
            <RowActions name={task.title}>
              <EditTaskButton task={task} />
              <DeleteTaskButton task={task} />
            </RowActions>
          </li>
        ))}
      </ul>
    </>
  )
}

/** Shared by the list, board and calendar. */
export function FilterBar({ after, children }: { after?: ReactNode; children?: ReactNode }) {
  const { data, filters, setFilters } = useTasks()
  const set = (name: keyof typeof filters) => (event: { target: { value: string } }) => setFilters({ ...filters, [name]: event.target.value })
  const choices: [keyof typeof filters, string, [string, string][]][] = [
    ['project', 'Project', [['none', 'No project'], ...data.projects.map((project): [string, string] => [project.id, project.name])]],
    ['priority', 'Priority', Object.entries(PRIORITIES)],
    ['category', 'Category', categoriesOf(data.tasks).map((name) => [name, name])],
    ['tag', 'Tag', tagsOf(data.tasks).map((name) => [name, name])],
  ]
  return (
    <div className="toolbar">
      <Filters inUse={Object.values(filters)}>
        <label>
          Search
          <input type="search" value={filters.search} onChange={set('search')} placeholder="Title, notes or tag" />
        </label>
        {choices.map(
          ([name, label, values]) =>
            (values.length > 0 || filters[name]) && (
              <label key={name}>
                {label}
                <select value={filters[name]} onChange={set(name)}>
                  <option value="">All</option>
                  {values.map(([value, text]) => (
                    <option key={value} value={value}>
                      {text}
                    </option>
                  ))}
                </select>
              </label>
            ),
        )}
        {children}
      </Filters>
      {after}
    </div>
  )
}
