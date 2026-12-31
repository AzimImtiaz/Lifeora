import { ArrowLeft, Check, Paperclip } from 'lucide-react'
import { useCallback, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { RowActions } from '../components/Phone'
import { ConfirmButton, ModalButton } from '../components/Modal'
import { RemoteView } from '../components/RemoteView'
import { Field, Form } from '../components/form'
import { Card, EmptyState, Meter } from '../components/ui'
import { downloadFile } from '../lib/csv'
import { formatDate, formatNumber, localDay } from '../lib/format'
import { useAction } from '../lib/useAction'
import { attempt, useRemote } from '../lib/useRemote'
import { useToday } from '../lib/useToday'
import type { Task } from './api'
import { dueText, isOverdue, statusChange } from './shared'
import { DeleteTaskButton, EditTaskButton, Failure, PriorityTag, StatusSelect } from './task-ui'
import { useTasks } from './TasksLayout'

export function TaskPage() {
  const { data } = useTasks()
  const { taskId } = useParams()
  const task = data.tasks.find((item) => item.id === taskId)
  return (
    <div className="stack">
      <Link to="/tasks" className="back-link">
        <ArrowLeft aria-hidden="true" />
        All tasks
      </Link>
      {task ? (
        <Details key={task.id} task={task} />
      ) : (
        <EmptyState icon={ArrowLeft} title="Task not found">
          The task may have been deleted.
        </EmptyState>
      )}
    </div>
  )
}

function Details({ task }: { task: Task }) {
  const { api, data, refresh } = useTasks()
  const today = useToday()
  const navigate = useNavigate()
  const { busy, failure, run } = useAction()
  const project = data.projects.find((item) => item.id === task.project_id)
  return (
    <>
      <div className="section-head">
        <h2>{task.title}</h2>
        <div className="actions">
          <EditTaskButton task={task} className="button" />
          <DeleteTaskButton task={task} className="button danger" onDeleted={() => void navigate('/tasks', { replace: true })} />
        </div>
      </div>
      <Failure>{failure}</Failure>
      <Card title="Details" aside={<PriorityTag priority={task.priority} />}>
        <dl className="summary details">
          <div>
            <dt>Status</dt>
            <dd>
              <StatusSelect
                task={task}
                disabled={busy}
                onChange={(status) =>
                  void run(async () => {
                    await api.updateTask(task.id, statusChange(status, today))
                    refresh()
                  })
                }
              />
            </dd>
          </div>
          <div>
            <dt>Due date</dt>
            <dd className={isOverdue(task, today) ? 'status-text late' : undefined}>{dueText(task, today)}</dd>
          </div>
          {task.start_on && (
            <div>
              <dt>Start date</dt>
              <dd>{formatDate(task.start_on)}</dd>
            </div>
          )}
          {project && (
            <div>
              <dt>Project</dt>
              <dd>
                <Link to={`/tasks/projects/${project.id}`}>{project.name}</Link>
              </dd>
            </div>
          )}
          {task.category && (
            <div>
              <dt>Category</dt>
              <dd>{task.category}</dd>
            </div>
          )}
          {task.tags.length > 0 && (
            <div>
              <dt>Tags</dt>
              <dd>{task.tags.map((tag) => `#${tag}`).join(' ')}</dd>
            </div>
          )}
          <div>
            <dt>Added</dt>
            <dd>{formatDate(localDay(task.created_at))}</dd>
          </div>
        </dl>
        {task.notes && <p className="note spaced">{task.notes}</p>}
      </Card>
      <Subtasks task={task} />
      <Attachments task={task} />
    </>
  )
}

function Subtasks({ task }: { task: Task }) {
  const { api, data, refresh } = useTasks()
  const { busy, failure, run } = useAction()
  const [added, setAdded] = useState(0)
  const items = data.subtasks.filter((item) => item.task_id === task.id)
  const done = items.filter((item) => item.done).length
  return (
    <Card title="Subtasks">
      {items.length > 0 && <Meter label="Completed" value={`${done} of ${items.length}`} percent={Math.round((done / items.length) * 100)} />}
      <Failure>{failure}</Failure>
      <ul className="records spaced">
        {items.map((item) => (
          <li key={item.id} className={item.done ? 'finished' : undefined}>
            <button
              className="check"
              type="button"
              aria-pressed={item.done}
              aria-label={`Completed: ${item.title}`}
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await api.updateSubtask(item.id, { done: !item.done })
                  refresh()
                })
              }
            >
              <Check aria-hidden="true" />
            </button>
            <div>
              <strong>{item.title}</strong>
            </div>
            <RowActions name={item.title}>
              <ModalButton className="small-button" label="Edit" ariaLabel={`Edit subtask: ${item.title}`} title="Edit subtask">
                {(close) => (
                  <SubtaskForm
                    title={item.title}
                    label="Save subtask"
                    onSave={async (title) => {
                      await api.updateSubtask(item.id, { title })
                      close()
                      refresh()
                    }}
                  />
                )}
              </ModalButton>
              <ConfirmButton
                className="small-button"
                label="Delete"
                ariaLabel={`Delete subtask: ${item.title}`}
                title="Delete subtask"
                message={`${item.title} will be deleted. This cannot be undone.`}
                onConfirm={async () => {
                  await api.removeSubtask(item.id)
                  refresh()
                }}
              />
            </RowActions>
          </li>
        ))}
      </ul>
      {/* A new key empties the field after each one, ready for the next. */}
      <SubtaskForm
        key={added}
        label="Add subtask"
        again={added > 0}
        onSave={async (title) => {
          await api.addSubtask({ task_id: task.id, title, position: Math.max(0, ...items.map((item) => item.position + 1)) })
          setAdded(added + 1)
          refresh()
        }}
      />
    </Card>
  )
}

function SubtaskForm({ title, label, again, onSave }: { title?: string; label: string; again?: boolean; onSave: (title: string) => Promise<void> }) {
  return (
    <Form submitLabel={label} validate={(v) => ({ title: v.title?.trim() ? undefined : 'Enter a title.' })} onSubmit={(v) => attempt(() => onSave(v.title?.trim() ?? ''))}>
      {(errors) => <Field label={title === undefined ? 'New subtask' : 'Title'} name="title" maxLength={200} defaultValue={title} autoFocus={again} error={errors.title} />}
    </Form>
  )
}

const size = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${formatNumber(Math.round((bytes / 1024 / 1024) * 10) / 10)} MB`)

function Attachments({ task }: { task: Task }) {
  const { api } = useTasks()
  const { busy, failure, run } = useAction()
  const input = useRef<HTMLInputElement>(null)
  const remote = useRemote(useCallback(() => api.attachments(task.id), [api, task.id]))
  const upload = async (files: File[]) => {
    await run(async () => {
      for (const file of files) await api.addAttachment(task.id, file)
    })
    remote.reload()
    if (input.current) input.current.value = ''
  }
  return (
    <Card title="Attachments" aside={<span className="muted">Private, up to 10 MB each</span>}>
      <Failure>{failure}</Failure>
      <RemoteView remote={remote}>
        {(files) =>
          files.length ? (
            <ul className="records">
              {files.map((file) => (
                <li key={file.id}>
                  <Paperclip aria-hidden="true" />
                  <div>
                    <strong>{file.name}</strong>
                    <span>{size(file.size_bytes)}</span>
                  </div>
                  <RowActions name={file.name}>
                    <button
                      className="small-button"
                      type="button"
                      disabled={busy}
                      aria-label={`Download ${file.name}`}
                      onClick={() => run(async () => downloadFile(file.name, await api.readAttachment(file.path), 'application/octet-stream'))}
                    >
                      Download
                    </button>
                    <ConfirmButton
                      className="small-button"
                      label="Delete"
                      ariaLabel={`Delete ${file.name}`}
                      title="Delete file"
                      message={`${file.name} will be deleted. This cannot be undone.`}
                      onConfirm={async () => {
                        await api.removeAttachment(file)
                        remote.reload()
                      }}
                    />
                  </RowActions>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">No files attached.</p>
          )
        }
      </RemoteView>
      <label className={busy ? 'button file disabled' : 'button file'}>
        <Paperclip aria-hidden="true" />
        {busy ? 'Please wait' : 'Attach files'}
        <input ref={input} className="sr-only" type="file" multiple disabled={busy} onChange={(event) => void upload([...(event.target.files ?? [])])} />
      </label>
    </Card>
  )
}
