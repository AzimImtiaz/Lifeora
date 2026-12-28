import type { SupabaseClient } from '@supabase/supabase-js'
import { all, check } from '../lib/database'
import { addOrWait } from '../lib/waiting'
import { loadProfile } from '../lib/profile'
import { UserError } from '../lib/useRemote'

export type TaskStatus = 'todo' | 'in_progress' | 'done'
export type Priority = 'low' | 'normal' | 'high' | 'urgent'
export type ProjectStatus = 'active' | 'paused' | 'done' | 'archived'
export interface TaskInput {
  title: string
  notes: string
  project_id: string | null
  category: string | null
  tags: string[]
  priority: Priority
  status: TaskStatus
  start_on: string | null
  due_on: string | null
  completed_on: string | null
}
export interface Task extends TaskInput {
  id: string
  created_at: string
}
export interface Subtask {
  id: string
  task_id: string
  title: string
  done: boolean
  position: number
}
export interface ProjectInput {
  name: string
  description: string
  status: ProjectStatus
  due_on: string | null
}
export interface Project extends ProjectInput {
  id: string
}
export interface MilestoneInput {
  title: string
  due_on: string | null
}
export interface Milestone extends MilestoneInput {
  id: string
  project_id: string
  done: boolean
}
export interface Attachment {
  id: string
  name: string
  path: string
  size_bytes: number
}
export interface ReminderSettings {
  remind_days_before: number
  remind_overdue: boolean
}
export type Due = Pick<Task, 'id' | 'title' | 'status' | 'due_on'>

export const MAX_FILE_BYTES = 10 * 1024 * 1024
const BUCKET = 'attachments'

/** All reads and writes for tasks. The database limits every one of them to the signed-in user. */
export function createTasksApi(client: SupabaseClient, userId: string) {
  const table = (name: string) => client.from(name)
  const remove = async (name: string, id: string) => void check(await table(name).delete().eq('id', id))
  const update = async (name: string, id: string, input: object) => void check(await table(name).update(input).eq('id', id))
  const files = client.storage.from(BUCKET)
  const attachments = async (task: string) => check(await table('task_attachments').select('id, name, path, size_bytes').eq('task_id', task).order('created_at').order('id')) as Attachment[]
  /** Deleting a file that is already gone also counts as done, so a failed attempt can be repeated. */
  const removeFiles = async (paths: string[]) => {
    if (paths.length) check(await files.remove(paths))
  }

  return {
    settings: async () =>
      (await loadProfile(client, userId)) as ReminderSettings & { week_starts_on: number },
    saveSettings: async (input: ReminderSettings) => void check(await table('profiles').update(input).eq('user_id', userId)),

    tasks: () =>
      all<Task>((from, to) =>
        table('tasks').select('id, title, notes, project_id, category, tags, priority, status, start_on, due_on, completed_on, created_at').order('created_at').order('id').range(from, to),
      ),
    /** Unfinished tasks due up to a day, for reminders. */
    due: (until: string) => all<Due>((from, to) => table('tasks').select('id, title, status, due_on').neq('status', 'done').lte('due_on', until).order('due_on').order('id').range(from, to)),
    addTask: (input: TaskInput) => addOrWait(client, 'tasks', input),
    addTasks: (input: TaskInput[]) => addOrWait(client, 'tasks', input),
    updateTask: (id: string, input: Partial<TaskInput>) => update('tasks', id, input),
    removeTask: async (id: string) => {
      await removeFiles((await attachments(id)).map((file) => file.path))
      await remove('tasks', id)
    },

    subtasks: () => all<Subtask>((from, to) => table('subtasks').select('id, task_id, title, done, position').order('position').order('created_at').order('id').range(from, to)),
    addSubtask: async (input: Pick<Subtask, 'task_id' | 'title' | 'position'>) => void check(await table('subtasks').insert(input)),
    updateSubtask: (id: string, input: Partial<Pick<Subtask, 'title' | 'done'>>) => update('subtasks', id, input),
    removeSubtask: (id: string) => remove('subtasks', id),

    projects: () => all<Project>((from, to) => table('projects').select('id, name, description, status, due_on').order('name').order('id').range(from, to)),
    addProject: async (input: ProjectInput) => (check(await table('projects').insert(input).select('id').single()) as { id: string }).id,
    updateProject: (id: string, input: Partial<ProjectInput>) => update('projects', id, input),
    removeProject: (id: string) => remove('projects', id),

    milestones: () => all<Milestone>((from, to) => table('project_milestones').select('id, project_id, title, due_on, done').order('due_on').order('created_at').order('id').range(from, to)),
    addMilestone: async (input: MilestoneInput & { project_id: string }) => void check(await table('project_milestones').insert(input)),
    updateMilestone: (id: string, input: Partial<Milestone>) => update('project_milestones', id, input),
    removeMilestone: (id: string) => remove('project_milestones', id),

    attachments,
    addAttachment: async (task_id: string, file: File) => {
      if (!file.size) throw new UserError(`${file.name} is empty.`)
      if (file.size > MAX_FILE_BYTES) throw new UserError(`${file.name} is larger than 10 MB.`)
      const path = `${userId}/${task_id}/${crypto.randomUUID()}`
      check(await files.upload(path, await file.arrayBuffer(), { contentType: 'application/octet-stream' }))
      try {
        check(await table('task_attachments').insert({ task_id, name: file.name.trim().slice(-200), path, size_bytes: file.size }))
      } catch (error) {
        await files.remove([path])
        throw error
      }
    },
    readAttachment: async (path: string) => check<Blob>(await files.download(path)),
    removeAttachment: async ({ id, path }: Attachment) => {
      await removeFiles([path])
      await remove('task_attachments', id)
    },
  }
}

export type TasksApi = ReturnType<typeof createTasksApi>
