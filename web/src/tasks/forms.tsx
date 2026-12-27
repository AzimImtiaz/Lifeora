import { useId } from 'react'
import { Field, Form, Select, TextArea } from '../components/form'
import { attempt } from '../lib/useRemote'
import type { Milestone, MilestoneInput, Priority, Project, ProjectInput, ProjectStatus, Task, TaskInput, TaskStatus } from './api'
import { PRIORITIES, PROJECT_STATUSES, STATUSES, categoriesOf, parseTags, statusChange, type TaskData } from './shared'

const options = (labels: Record<string, string>) =>
  Object.entries(labels).map(([value, label]) => (
    <option key={value} value={value}>
      {label}
    </option>
  ))

export function TaskForm({ task, preset, data, today, onSave }: { task?: Task; preset?: Partial<TaskInput>; data: TaskData; today: string; onSave: (input: TaskInput) => Promise<void> }) {
  const list = useId()
  const start = task ?? preset
  return (
    <Form
      submitLabel="Save task"
      validate={(v) => {
        const tags = parseTags(v.tags ?? '')
        return {
          title: v.title?.trim() ? undefined : 'Enter a title.',
          due_on: v.start_on && v.due_on && v.due_on < v.start_on ? 'The due date must not be before the start date.' : undefined,
          tags: tags.length > 20 ? 'Use at most 20 tags.' : tags.some((tag) => tag.length > 40) ? 'Keep each tag under 40 characters.' : undefined,
        }
      }}
      onSubmit={(v) =>
        attempt(() => {
          const status = v.status as TaskStatus
          return onSave({
            title: v.title?.trim() ?? '',
            notes: v.notes?.trim() ?? '',
            project_id: v.project_id || null,
            category: v.category?.trim() || null,
            tags: parseTags(v.tags ?? ''),
            priority: v.priority as Priority,
            start_on: v.start_on || null,
            due_on: v.due_on || null,
            // Editing a task that was already completed keeps the day it was completed.
            ...(task?.status === status ? { status, completed_on: task.completed_on } : statusChange(status, today)),
          })
        })
      }
    >
      {(errors) => (
        <>
          <Field label="Title" name="title" maxLength={200} defaultValue={start?.title} error={errors.title} />
          <TextArea label="Description" name="notes" maxLength={10000} defaultValue={start?.notes} />
          <div className="field-row">
            <Field label="Start date" name="start_on" type="date" defaultValue={start?.start_on ?? ''} />
            <Field label="Due date" name="due_on" type="date" defaultValue={start?.due_on ?? ''} error={errors.due_on} />
          </div>
          <div className="field-row">
            <Select label="Priority" name="priority" defaultValue={start?.priority ?? 'normal'}>
              {options(PRIORITIES)}
            </Select>
            <Select label="Status" name="status" defaultValue={start?.status ?? 'todo'}>
              {options(STATUSES)}
            </Select>
          </div>
          <div className="field-row">
            <Select label="Project" name="project_id" defaultValue={start?.project_id ?? ''}>
              <option value="">No project</option>
              {data.projects
                .filter((project) => !['done', 'archived'].includes(project.status) || project.id === start?.project_id)
                .map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
            </Select>
            <Field label="Category" name="category" maxLength={200} list={list} defaultValue={start?.category ?? ''} />
            <datalist id={list}>
              {categoriesOf(data.tasks).map((category) => (
                <option key={category} value={category} />
              ))}
            </datalist>
          </div>
          <Field label="Tags" name="tags" defaultValue={start?.tags?.join(', ')} hint="Separate tags with commas." error={errors.tags} />
        </>
      )}
    </Form>
  )
}

export function ProjectForm({ project, onSave }: { project?: Project; onSave: (input: ProjectInput) => Promise<void> }) {
  return (
    <Form
      submitLabel="Save project"
      validate={(v) => ({ name: v.name?.trim() ? undefined : 'Enter a name.' })}
      onSubmit={(v) => attempt(() => onSave({ name: v.name?.trim() ?? '', description: v.description?.trim() ?? '', status: v.status as ProjectStatus, due_on: v.due_on || null }))}
    >
      {(errors) => (
        <>
          <Field label="Name" name="name" maxLength={200} defaultValue={project?.name} error={errors.name} />
          <TextArea label="Description" name="description" maxLength={10000} defaultValue={project?.description} />
          <div className="field-row">
            <Field label="Deadline" name="due_on" type="date" defaultValue={project?.due_on ?? ''} />
            <Select label="Status" name="status" defaultValue={project?.status ?? 'active'}>
              {options(PROJECT_STATUSES)}
            </Select>
          </div>
        </>
      )}
    </Form>
  )
}

export function MilestoneForm({ milestone, onSave }: { milestone?: Milestone; onSave: (input: MilestoneInput) => Promise<void> }) {
  return (
    <Form
      submitLabel="Save milestone"
      validate={(v) => ({ title: v.title?.trim() ? undefined : 'Enter a title.' })}
      onSubmit={(v) => attempt(() => onSave({ title: v.title?.trim() ?? '', due_on: v.due_on || null }))}
    >
      {(errors) => (
        <>
          <Field label="Title" name="title" maxLength={200} defaultValue={milestone?.title} error={errors.title} />
          <Field label="Due date" name="due_on" type="date" defaultValue={milestone?.due_on ?? ''} />
        </>
      )}
    </Form>
  )
}
