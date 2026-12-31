import { ArrowLeft, Check } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router'
import { RowActions } from '../components/Phone'
import { ConfirmButton, ModalButton } from '../components/Modal'
import { Loading } from '../components/RemoteView'
import { Card, EmptyState, Meter } from '../components/ui'
import { formatDate } from '../lib/format'
import { useAction } from '../lib/useAction'
import { useToday } from '../lib/useToday'
import type { Project } from './api'
import { MilestoneForm, ProjectForm } from './forms'
import { projectDue } from './Projects'
import { PROJECT_STATUSES, isOverdue, progressOf, sortTasks } from './shared'
import { AddTaskButton, Failure, TaskList } from './task-ui'
import { useTasks } from './TasksLayout'

export function ProjectPage() {
  const { data, pending } = useTasks()
  const { projectId } = useParams()
  const project = data.projects.find((item) => item.id === projectId)
  return (
    <div className="stack">
      <Link to="/tasks/projects" className="back-link">
        <ArrowLeft aria-hidden="true" />
        All projects
      </Link>
      {project ? (
        <Details key={project.id} project={project} />
      ) : pending ? (
        <Loading />
      ) : (
        <EmptyState icon={ArrowLeft} title="Project not found">
          The project may have been deleted.
        </EmptyState>
      )}
    </div>
  )
}

function Details({ project }: { project: Project }) {
  const { api, data, refresh } = useTasks()
  const today = useToday()
  const navigate = useNavigate()
  const { busy, failure, run } = useAction()
  const tasks = sortTasks(
    data.tasks.filter((task) => task.project_id === project.id),
    'due',
  )
  const milestones = data.milestones.filter((item) => item.project_id === project.id)
  const progress = progressOf(tasks)
  const due = projectDue(project, today)
  const late = tasks.filter((task) => isOverdue(task, today)).length
  const canFinish = ['active', 'paused'].includes(project.status) && progress.total > 0 && progress.done === progress.total
  const change = (work: () => Promise<void>) =>
    run(async () => {
      await work()
      refresh()
    })
  return (
    <>
      <div className="section-head">
        <h2>{project.name}</h2>
        <div className="actions">
          <ModalButton label="Edit" ariaLabel={`Edit project: ${project.name}`} title="Edit project">
            {(close) => (
              <ProjectForm
                project={project}
                onSave={async (input) => {
                  await api.updateProject(project.id, input)
                  close()
                  refresh()
                }}
              />
            )}
          </ModalButton>
          <ConfirmButton
            label="Delete"
            className="button danger"
            ariaLabel={`Delete project: ${project.name}`}
            title="Delete project"
            message={`${project.name} and its milestones will be deleted. Its tasks are kept without a project. This cannot be undone.`}
            onConfirm={async () => {
              await api.removeProject(project.id)
              await navigate('/tasks/projects', { replace: true })
              refresh()
            }}
          />
        </div>
      </div>
      <Failure>{failure}</Failure>
      {canFinish && (
        <p className="alert running">
          <Check aria-hidden="true" />
          <span>Every task is completed.</span>
          <button className="small-button" type="button" disabled={busy} onClick={() => change(() => api.updateProject(project.id, { status: 'done' }))}>
            Mark project as completed
          </button>
        </p>
      )}
      <Card title="Progress">
        <Meter label="Tasks completed" value={progress.total ? `${progress.done} of ${progress.total} · ${progress.percent}%` : 'No tasks yet'} percent={progress.percent} />
        <dl className="summary details spaced">
          <div>
            <dt>Status</dt>
            <dd>{PROJECT_STATUSES[project.status]}</dd>
          </div>
          <div>
            <dt>Deadline</dt>
            <dd className={due.late ? 'status-text late' : undefined}>{due.text}</dd>
          </div>
          <div>
            <dt>Overdue tasks</dt>
            <dd>{late}</dd>
          </div>
        </dl>
        {project.description && <p className="note spaced">{project.description}</p>}
      </Card>
      <Card
        title="Milestones"
        aside={
          <ModalButton className="small-button" label="Add milestone" title="Add milestone">
            {(close) => (
              <MilestoneForm
                onSave={async (input) => {
                  await api.addMilestone({ ...input, project_id: project.id })
                  close()
                  refresh()
                }}
              />
            )}
          </ModalButton>
        }
      >
        {milestones.length ? (
          <ul className="records">
            {milestones.map((item) => {
              const overdue = !item.done && item.due_on !== null && item.due_on < today
              return (
                <li key={item.id} className={item.done ? 'finished' : undefined}>
                  <button className="check" type="button" aria-pressed={item.done} aria-label={`Reached: ${item.title}`} disabled={busy} onClick={() => change(() => api.updateMilestone(item.id, { done: !item.done }))}>
                    <Check aria-hidden="true" />
                  </button>
                  <div>
                    <strong>{item.title}</strong>
                    <span className={overdue ? 'status-text late' : 'status-text'}>{item.due_on ? `${overdue ? 'Overdue, was due' : 'Due'} ${formatDate(item.due_on)}` : 'No due date'}</span>
                  </div>
                  <RowActions name={item.title}>
                    <ModalButton className="small-button" label="Edit" ariaLabel={`Edit milestone: ${item.title}`} title="Edit milestone">
                      {(close) => (
                        <MilestoneForm
                          milestone={item}
                          onSave={async (input) => {
                            await api.updateMilestone(item.id, input)
                            close()
                            refresh()
                          }}
                        />
                      )}
                    </ModalButton>
                    <ConfirmButton
                      className="small-button"
                      label="Delete"
                      ariaLabel={`Delete milestone: ${item.title}`}
                      title="Delete milestone"
                      message={`${item.title} will be deleted. This cannot be undone.`}
                      onConfirm={async () => {
                        await api.removeMilestone(item.id)
                        refresh()
                      }}
                    />
                  </RowActions>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="muted">No milestones yet.</p>
        )}
      </Card>
      <Card title="Tasks" aside={<AddTaskButton className="small-button" preset={{ project_id: project.id }} />}>
        {tasks.length ? <TaskList tasks={tasks} /> : <p className="muted">No tasks in this project yet.</p>}
      </Card>
    </>
  )
}
