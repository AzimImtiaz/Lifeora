import { useState } from 'react'
import { Link } from 'react-router'
import { useAction } from '../lib/useAction'
import { useToday } from '../lib/useToday'
import type { Task, TaskStatus } from './api'
import { STATUSES, dueText, isOverdue, matches, sortTasks, statusChange } from './shared'
import { AddTaskButton, Failure, FilterBar, PriorityTag, StatusSelect, taskPath, useTaskDetails } from './task-ui'
import { useTasks } from './TasksLayout'

const COMPLETED = 20

/** Cards move by dragging, or with the status menu on each card, which also works by touch and keyboard. */
export function BoardPage() {
  const { api, data, filters, refresh } = useTasks()
  const today = useToday()
  const details = useTaskDetails()
  const [over, setOver] = useState<TaskStatus>()
  const { busy, failure, run } = useAction()
  const tasks = sortTasks(
    data.tasks.filter((task) => matches(task, filters, data.projects)),
    'due',
  )
  const move = (task: Task | undefined, status: TaskStatus) => {
    if (!task || task.status === status || busy) return
    void run(async () => {
      await api.updateTask(task.id, statusChange(status, today))
      refresh()
    })
  }
  return (
    <div className="stack">
      <FilterBar />
      <Failure>{failure}</Failure>
      <div className="board">
        {(Object.keys(STATUSES) as TaskStatus[]).map((status) => {
          const own = tasks.filter((task) => task.status === status)
          const cards = status === 'done' ? own.slice(0, COMPLETED) : own
          return (
            <section
              key={status}
              aria-label={STATUSES[status]}
              className={over === status ? 'board-column over' : 'board-column'}
              onDragOver={(event) => {
                event.preventDefault()
                setOver(status)
              }}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(undefined)
              }}
              onDrop={(event) => {
                event.preventDefault()
                setOver(undefined)
                const id = event.dataTransfer.getData('text/plain')
                move(
                  data.tasks.find((task) => task.id === id),
                  status,
                )
              }}
            >
              <div className="card-head">
                <h2>
                  {STATUSES[status]} <span className="muted">{own.length}</span>
                </h2>
                <AddTaskButton className="small-button" label="Add" ariaLabel={`Add task to ${STATUSES[status]}`} preset={statusChange(status, today)} />
              </div>
              {cards.length ? (
                <ul>
                  {cards.map((task) => (
                    <li
                      key={task.id}
                      className="board-card"
                      draggable
                      onDragStart={(event) => {
                        event.dataTransfer.setData('text/plain', task.id)
                        event.dataTransfer.effectAllowed = 'move'
                      }}
                      onDragEnd={() => setOver(undefined)}
                    >
                      <Link className="plain-link" to={taskPath(task.id)} draggable={false}>
                        {task.title}
                      </Link>
                      <span className={isOverdue(task, today) ? 'status-text late' : 'status-text'}>{dueText(task, today)}</span>
                      {details(task).length > 0 && <span className="status-text">{details(task).join(' · ')}</span>}
                      <div className="board-foot">
                        <PriorityTag priority={task.priority} />
                        <StatusSelect task={task} disabled={busy} onChange={(next) => move(task, next)} />
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">No tasks.</p>
              )}
              {own.length > cards.length && <Link to="/tasks?show=done">{`All ${own.length} completed tasks`}</Link>}
            </section>
          )
        })}
      </div>
    </div>
  )
}
