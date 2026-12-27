import { FolderKanban, Plus } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { ModalButton } from '../components/Modal'
import { Card, EmptyState, Meter } from '../components/ui'
import { formatDate } from '../lib/format'
import { useToday } from '../lib/useToday'
import type { Project } from './api'
import { ProjectForm } from './forms'
import { PROJECT_STATUSES, progressOf } from './shared'
import { useTasks } from './TasksLayout'

/** Only running projects can be late. */
export const projectDue = (project: Project, today: string) => {
  const late = ['active', 'paused'].includes(project.status) && project.due_on !== null && project.due_on < today
  return { late, text: !project.due_on ? 'No deadline' : `${late ? 'Overdue, was due' : 'Due'} ${formatDate(project.due_on)}` }
}

export function Projects() {
  const { api, data, refresh } = useTasks()
  const today = useToday()
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('open')
  const found = data.projects.filter(
    (project) =>
      (status === 'all' || (status === 'open' ? ['active', 'paused'].includes(project.status) : project.status === status)) && `${project.name} ${project.description}`.toLowerCase().includes(search.trim().toLowerCase()),
  )
  return (
    <div className="stack">
      <div className="toolbar">
        <label>
          Search
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name or description" />
        </label>
        <label>
          Show
          <select value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="open">Active and paused</option>
            <option value="done">Completed</option>
            <option value="archived">Archived</option>
            <option value="all">All</option>
          </select>
        </label>
        <ModalButton
          className="button primary push"
          title="Add project"
          label={
            <>
              <Plus aria-hidden="true" />
              Add project
            </>
          }
        >
          {() => (
            <ProjectForm
              onSave={async (input) => {
                const id = await api.addProject(input)
                refresh()
                await navigate(`/tasks/projects/${id}`)
              }}
            />
          )}
        </ModalButton>
      </div>
      {found.length ? (
        <div className="card-grid">
          {found.map((project) => {
            const progress = progressOf(data.tasks.filter((task) => task.project_id === project.id))
            const due = projectDue(project, today)
            return (
              <Card key={project.id} title={project.name} aside={<Link to={`/tasks/projects/${project.id}`} aria-label={`Open ${project.name}`}>Open</Link>}>
                <p className={due.late ? 'status-text late card-line' : 'status-text card-line'}>{`${PROJECT_STATUSES[project.status]} · ${due.text}`}</p>
                <Meter label="Progress" value={progress.total ? `${progress.done} of ${progress.total} tasks · ${progress.percent}%` : 'No tasks yet'} percent={progress.percent} />
              </Card>
            )
          })}
        </div>
      ) : (
        <EmptyState icon={FolderKanban} title={data.projects.length ? 'No matching projects' : 'No projects yet'}>
          {data.projects.length ? 'Try another search or status.' : 'Add a project to group tasks, set milestones and follow progress.'}
        </EmptyState>
      )}
    </div>
  )
}
