import { createEvent, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { card, closeApps, dialog, openApp, press, submit, PASSWORD, visit } from './app'
import { ALICE, createDatabase } from './database'
import { createTestServer, type TestServer } from './server'

const AMINA = 'amina@example.test'
const RAFI = 'rafi@example.test'
const TODAY = '2026-12-27'
const RETRIES = { timeout: 15_000 }
let server: TestServer
let amina: string

beforeAll(async () => {
  server = await createTestServer()
  amina = await server.addUser(AMINA, PASSWORD, 'Amina')
  await server.addUser(RAFI, PASSWORD, 'Rafi')
}, 30_000)
beforeEach(async () => {
  // A Sunday.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 27, 9) })
  await server.database.db.exec('delete from public.tasks; delete from public.projects; delete from storage.objects; update public.profiles set remind_days_before = 1, remind_overdue = true')
  server.files.clear()
})
afterEach(async () => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  server.auth.state.offline = false
  await closeApps()
})

const rows = async (sql: string) => (await server.database.db.query<Record<string, unknown>>(sql)).rows
const add = (table: string, values: Record<string, unknown>) => server.database.insert(amina, table, values)
const titles = async (name: string | RegExp) =>
  within(await card(name))
    .getAllByRole('link')
    .map((link) => link.textContent)

describe('rules in the database', () => {
  it('keeps everything that was saved before the tasks migration', async () => {
    const { db } = await createDatabase({
      '20261227130000_task_details.sql': `
        insert into public.projects (id, user_id, name, status) values ('00000000-0000-4000-9000-000000000001', '${ALICE}', 'Old project', 'paused');
        insert into public.tasks (user_id, project_id, title, priority, status, due_on) values
          ('${ALICE}', '00000000-0000-4000-9000-000000000001', 'Old task', 'normal', 'todo', '2026-01-05'), ('${ALICE}', null, 'Old done', 'high', 'done', null);`,
    })
    expect((await db.query('select title, priority, status, due_on::text, start_on, tags, project_id is not null as linked from public.tasks order by title desc')).rows).toEqual([
      { title: 'Old task', priority: 'normal', status: 'todo', due_on: '2026-01-05', start_on: null, tags: [], linked: true },
      { title: 'Old done', priority: 'high', status: 'done', due_on: null, start_on: null, tags: [], linked: false },
    ])
    await db.close()
  })

  it('refuses impossible values', async () => {
    await expect(add('tasks', { title: 'x', start_on: '2026-12-28', due_on: TODAY })).rejects.toThrow(/tasks_dates/)
    await expect(add('tasks', { title: 'x', priority: 'extreme' })).rejects.toThrow(/tasks_priority_check/)
    await expect(add('tasks', { title: 'x', tags: ['a', ''] })).rejects.toThrow(/check constraint/)
    await expect(add('tasks', { title: 'x', status: 'todo', completed_on: TODAY })).rejects.toThrow(/check constraint/)
  })
})

describe('tasks', () => {
  it('adds, checks, edits, completes, reopens and deletes a task', async () => {
    await add('projects', { name: 'Thesis' })
    await openApp(server, '/tasks', AMINA)
    expect(await screen.findByText('No tasks yet')).toBeVisible()
    await press('Add task')
    const box = await dialog('Add task')
    fireEvent.change(within(box).getByLabelText('Start date'), { target: { value: '2026-12-30' } })
    fireEvent.change(within(box).getByLabelText('Due date'), { target: { value: '2026-12-29' } })
    await press('Save task', box)
    expect(within(box).getByText('Enter a title.')).toBeVisible()
    expect(within(box).getByText('The due date must not be before the start date.')).toBeVisible()
    await submit('Add task', { Title: 'Write intro', Description: 'Two pages', 'Due date': '2026-12-31', Priority: 'Urgent', Project: 'Thesis', Category: 'Writing', Tags: '#draft, Uni' }, 'Save task')
    const list = await card('All tasks')
    expect(within(list).getByText('Due 31 Dec 2026')).toBeVisible()
    expect(within(list).getByText('Thesis · Writing · #draft · #Uni')).toBeVisible()
    expect(within(list).getByText('Urgent')).toBeVisible()
    expect(await rows('select start_on::text, tags, priority, status, completed_on from public.tasks')).toEqual([{ start_on: '2026-12-30', tags: ['draft', 'Uni'], priority: 'urgent', status: 'todo', completed_on: null }])

    await press('Completed: Write intro')
    expect(await screen.findByText('Completed 27 Dec 2026')).toBeVisible()
    vi.setSystemTime(new Date(2026, 11, 28, 9))
    await press('Edit task: Write intro')
    await submit('Edit task', { Title: 'Write introduction' }, 'Save task')
    await screen.findByText('Write introduction')
    // Editing later does not move the day it was completed.
    expect(await rows('select status, completed_on::text from public.tasks')).toEqual([{ status: 'done', completed_on: TODAY }])
    await press('Completed: Write introduction')
    await waitFor(async () => expect(await rows('select status, completed_on from public.tasks')).toEqual([{ status: 'todo', completed_on: null }]))
    await press('Delete task: Write introduction')
    await submit('Delete task', {}, 'Delete task')
    expect(await screen.findByText('No tasks yet')).toBeVisible()
  })

  it('shows today, upcoming, overdue and completed tasks, and filters, sorts and exports them', async () => {
    const project = await add('projects', { name: 'Thesis' })
    await add('tasks', { title: 'Late', due_on: '2026-12-20', priority: 'low', project_id: project })
    await add('tasks', { title: 'Now', due_on: TODAY, tags: ['home'] })
    await add('tasks', { title: 'Next', due_on: '2027-01-02', priority: 'urgent', category: 'Lab' })
    await add('tasks', { title: 'Finished', status: 'done', completed_on: TODAY })
    const saved: Blob[] = []
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: (blob: Blob) => (saved.push(blob), 'blob:x'), revokeObjectURL: () => undefined }))
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
    await openApp(server, '/tasks', AMINA)
    expect(await titles('All tasks')).toEqual(['Late', 'Now', 'Next', 'Finished'])
    await userEvent.selectOptions(screen.getByLabelText('Sort by'), 'Priority')
    expect(await titles('All tasks')).toEqual(['Next', 'Now', 'Late', 'Finished'])
    for (const [button, name, expected] of [['Today (1)', 'Today tasks', ['Now']], ['Upcoming (1)', 'Upcoming tasks', ['Next']], ['Overdue (1)', 'Overdue tasks', ['Late']], ['Completed (1)', 'Completed tasks', ['Finished']]] as const) {
      await press(button)
      expect(await titles(name)).toEqual(expected)
    }
    await press('All (4)')
    await userEvent.selectOptions(screen.getByLabelText('Project'), 'Thesis')
    expect(await titles('All tasks')).toEqual(['Late'])
    // The filter is kept on the board.
    await userEvent.click(screen.getByRole('link', { name: 'Board' }))
    expect(within(await screen.findByRole('region', { name: 'To Do' })).getAllByRole('listitem')).toHaveLength(1)
    await userEvent.click(screen.getByRole('link', { name: 'List' }))
    await press('Clear filters')
    await userEvent.type(screen.getByLabelText('Search'), 'home')
    expect(await titles('All tasks')).toEqual(['Now'])
    await press('Export CSV')
    expect((await saved[0]?.text())?.split('\r\n')).toEqual([
      expect.stringContaining('"Title","Status","Priority"'),
      '"Now","To Do","Medium","","","home","","2026-12-27","","0","0",""',
    ])
    await userEvent.type(screen.getByLabelText('Search'), 'zzz')
    expect(screen.getByText('No matching tasks')).toBeVisible()
  })

  it('manages subtasks', async () => {
    const task = await add('tasks', { title: 'Pack' })
    await openApp(server, `/tasks/item/${task}`, AMINA)
    const section = await card('Subtasks')
    await press('Add subtask', section)
    expect(within(section).getByText('Enter a title.')).toBeVisible()
    for (const title of ['Socks', 'Books']) {
      await userEvent.type(within(section).getByLabelText('New subtask'), title)
      await press('Add subtask', section)
      expect(await within(section).findByText(title)).toBeVisible()
      expect(within(section).getByLabelText('New subtask')).toHaveValue('')
    }
    await press('Completed: Socks')
    expect(await within(section).findByText('1 of 2')).toBeVisible()
    await press('Edit subtask: Books')
    await submit('Edit subtask', { Title: 'Two books' }, 'Save subtask')
    await press('Delete subtask: Two books')
    await submit('Delete subtask', {}, 'Delete subtask')
    expect(await within(section).findByText('1 of 1')).toBeVisible()
    expect(await rows('select title, done, position from public.subtasks')).toEqual([{ title: 'Socks', done: true, position: 0 }])
  })

  it('attaches, downloads and deletes private files, and removes them with the task', async () => {
    const task = await add('tasks', { title: 'Report' })
    const downloads: Blob[] = []
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: (blob: Blob) => (downloads.push(blob), 'blob:x'), revokeObjectURL: () => undefined }))
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
    await openApp(server, `/tasks/item/${task}`, AMINA)
    const section = await card('Attachments')
    expect(await within(section).findByText('No files attached.')).toBeVisible()
    await userEvent.upload(within(section).getByLabelText('Attach files'), [new File(['first'], 'a.txt'), new File(['second'], 'b/c.txt')])
    expect(await within(section).findByText('a.txt')).toBeVisible()
    expect(within(section).getAllByRole('listitem')).toHaveLength(2)
    const stored = await rows('select name from storage.objects')
    expect(stored).toHaveLength(2)
    for (const { name } of stored) expect(name).toMatch(new RegExp(`^${amina}/${task}/[0-9a-f-]{36}$`))
    await press('Download a.txt')
    await waitFor(() => expect(downloads).toHaveLength(1))
    expect(await downloads[0]?.text()).toBe('first')

    const large = new File(['x'], 'large.bin')
    Object.defineProperty(large, 'size', { value: 10 * 1024 * 1024 + 1 })
    await userEvent.upload(within(section).getByLabelText('Attach files'), large)
    expect(await within(section).findByRole('alert')).toHaveTextContent('large.bin is larger than 10 MB.')

    await press('Delete a.txt')
    await submit('Delete file', {}, 'Delete file')
    await waitFor(() => expect(within(section).getAllByRole('listitem')).toHaveLength(1))
    expect(server.files.size).toBe(1)
    await press('Delete task: Report')
    await submit('Delete task', {}, 'Delete task')
    expect(await screen.findByText('No tasks yet')).toBeVisible()
    expect(server.files.size).toBe(0)
    expect(await rows('select 1 from public.task_attachments')).toEqual([])
  })

  it('leaves no stray file when its record cannot be saved', async () => {
    const task = await add('tasks', { title: 'Report' })
    await openApp(server, `/tasks/item/${task}`, AMINA)
    const section = await card('Attachments')
    await rows(`delete from public.tasks where id = '${task}'`)
    await userEvent.upload(within(section).getByLabelText('Attach files'), new File(['x'], 'x.txt'))
    expect(await within(section).findByRole('alert')).toHaveTextContent('That did not work')
    expect(server.files.size).toBe(0)
  })
})

describe('board and calendar', () => {
  it('moves cards by dragging and with the menu', async () => {
    const task = await add('tasks', { title: 'Solder' })
    await openApp(server, '/tasks/board', AMINA)
    const column = (name: string) => screen.getByRole('region', { name })
    const item = (await screen.findByRole('link', { name: 'Solder' })).closest('li') as HTMLElement
    const data = new Map<string, string>()
    const dataTransfer = { setData: (type: string, value: string) => data.set(type, value), getData: (type: string) => data.get(type) ?? '' }
    fireEvent.dragStart(item, { dataTransfer })
    const drag = createEvent.dragOver(column('In Progress'), { dataTransfer })
    fireEvent(column('In Progress'), drag)
    expect(drag.defaultPrevented).toBe(true)
    fireEvent.drop(column('In Progress'), { dataTransfer })
    expect(await within(column('In Progress')).findByRole('link', { name: 'Solder' })).toBeVisible()
    await userEvent.selectOptions(screen.getByLabelText('Status of Solder'), 'Completed')
    expect(await within(column('Completed')).findByRole('link', { name: 'Solder' })).toBeVisible()
    expect(await rows('select id, status, completed_on::text from public.tasks')).toEqual([{ id: task, status: 'done', completed_on: TODAY }])
    await press('Add task to In Progress')
    await submit('Add task', { Title: 'Test' }, 'Save task')
    expect(await within(column('In Progress')).findByRole('link', { name: 'Test' })).toBeVisible()
  })

  it('shows tasks, milestones and project deadlines by month, week and day', async () => {
    const project = await add('projects', { name: 'Thesis', due_on: '2026-12-31' })
    await add('project_milestones', { project_id: project, title: 'Draft', due_on: '2026-12-30' })
    await add('tasks', { title: 'Print', due_on: '2026-12-29' })
    await add('tasks', { title: 'Someday' })
    await openApp(server, '/tasks/calendar', AMINA)
    const day = (name: string) => within(screen.getByRole('region', { name }))
    expect(await screen.findByRole('heading', { name: 'December 2026' })).toBeVisible()
    expect(day('Tuesday 29 December').getByRole('link', { name: 'Print, medium priority, to do' })).toBeVisible()
    expect(day('Wednesday 30 December').getByRole('link', { name: 'Milestone: Draft' })).toBeVisible()
    expect(day('Thursday 31 December').getByRole('link', { name: 'Deadline: Thesis' })).toBeVisible()
    expect(screen.getByText('1 open task has no due date and is not shown here.')).toBeVisible()
    await press('Week')
    await press('Add task due on Friday 1 January')
    await submit('Add task', { Title: 'Rest' }, 'Save task')
    expect(await day('Friday 1 January').findByText('Rest')).toBeVisible()
    await userEvent.click(day('Friday 1 January').getByRole('link', { name: 'Open Friday 1 January' }))
    expect(await titles('Due this day')).toEqual(['Rest'])
    await press('Next day')
    expect(await screen.findByText('No tasks due')).toBeVisible()
  })
})

describe('projects and reports', () => {
  it('manages a project from start to completion, and keeps its tasks when deleted', async () => {
    await openApp(server, '/tasks/projects', AMINA)
    expect(await screen.findByText('No projects yet')).toBeVisible()
    await press('Add project')
    await submit('Add project', { Name: 'Robot', Description: 'Line follower', Deadline: '2026-12-26' }, 'Save project')
    const progress = await card('Progress')
    expect(within(progress).getByText('Overdue, was due 26 Dec 2026')).toBeVisible()
    await press('Add milestone')
    await submit('Add milestone', { Title: 'Chassis', 'Due date': '2026-12-30' }, 'Save milestone')
    await press('Reached: Chassis')
    await waitFor(async () => expect(await rows('select title, done from public.project_milestones')).toEqual([{ title: 'Chassis', done: true }]))
    await press('Edit milestone: Chassis')
    await submit('Edit milestone', { Title: 'Frame' }, 'Save milestone')
    for (const title of ['Wheels', 'Motor']) {
      await press('Add task')
      await submit('Add task', { Title: title }, 'Save task')
      await screen.findByText(title)
    }
    await press('Completed: Wheels')
    expect(await within(progress).findByText('1 of 2 · 50%')).toBeVisible()
    expect(screen.queryByText('Every task is completed.')).not.toBeInTheDocument()
    await press('Completed: Motor')
    await press('Mark project as completed')
    expect(await within(progress).findByText('Completed')).toBeVisible()
    await press('Delete milestone: Frame')
    await submit('Delete milestone', {}, 'Delete milestone')
    expect(await screen.findByText('No milestones yet.')).toBeVisible()
    await press('Delete project: Robot')
    await submit('Delete project', {}, 'Delete project')
    expect(await screen.findByText('No projects yet')).toBeVisible()
    expect(await rows('select title, project_id from public.tasks order by title')).toEqual([{ title: 'Motor', project_id: null }, { title: 'Wheels', project_id: null }])
  })

  it('reports productivity and projects from saved tasks', async () => {
    const project = await add('projects', { name: 'Thesis' })
    await add('tasks', { title: 'On time', status: 'done', completed_on: TODAY, due_on: TODAY, project_id: project, priority: 'high' })
    await add('tasks', { title: 'Too late', status: 'done', completed_on: TODAY, due_on: '2026-12-20' })
    await add('tasks', { title: 'Last week', status: 'done', completed_on: '2026-12-26' })
    await add('tasks', { title: 'Open', status: 'in_progress', due_on: '2026-12-20', project_id: project })
    // The database sets created_at itself, so it is moved into the tested week directly.
    await server.database.db.exec(`update public.tasks set created_at = '2026-12-27T06:00:00Z'`)
    await openApp(server, '/tasks/reports', AMINA)
    const values = async (name: string) => within(await card(name)).getAllByRole('definition').map((item) => item.textContent)
    expect(await values('Right now')).toEqual(['1', '1', '1', '3'])
    expect(await values('Productivity')).toEqual(['2', '1', '4', '50%'])
    expect(screen.getByRole('row', { name: '27 Dec 2026 4 2' })).toBeInTheDocument()
    expect(await values('Completed by priority')).toEqual(['0', '1', '1', '0'])
    expect(within(await card('Projects')).getByRole('row', { name: 'Thesis Active No deadline 1 of 2 50% 0 of 0' })).toBeVisible()
    await press('Month')
    expect(await values('Productivity')).toEqual(['3', '0', '4', '50%'])
    await press('Next month')
    expect(await screen.findByText('No tasks were added or completed in this month.')).toBeVisible()
  })
})

describe('reminders', () => {
  it('counts tasks in the menu on every page, following the settings', async () => {
    await add('tasks', { title: 'Late', due_on: '2026-12-20' })
    await add('tasks', { title: 'Tomorrow', due_on: '2026-12-28' })
    await add('tasks', { title: 'In a week', due_on: '2027-01-03' })
    await openApp(server, '/', AMINA)
    const nav = within(screen.getByRole('navigation', { name: 'Main' }))
    await userEvent.click(await nav.findByRole('link', { name: 'Tasks 2 need attention' }))
    expect(await screen.findByText('1 overdue, 1 due soon')).toBeVisible()
    await userEvent.click(screen.getByRole('link', { name: 'Reminders' }))
    await userEvent.selectOptions(await screen.findByLabelText('Remind me of due dates'), 'From 7 days before')
    await userEvent.click(screen.getByLabelText('Keep reminding me of overdue tasks'))
    await press('Save reminders')
    expect(await screen.findByText('Reminders saved.')).toBeVisible()
    expect(await screen.findByText('2 due soon')).toBeVisible()
    expect(await rows(`select remind_days_before, remind_overdue from public.profiles where user_id = '${amina}'`)).toEqual([{ remind_days_before: 7, remind_overdue: false }])
    // Another person's settings stay as they were.
    expect(await rows(`select distinct remind_days_before from public.profiles where user_id <> '${amina}'`)).toEqual([{ remind_days_before: 1 }])
  })

  it('sends one browser notification a day, only when turned on, without titles', async () => {
    const sent: string[] = []
    const FakeNotification = Object.assign(
      function (_title: string, { body }: { body: string }) {
        sent.push(body)
      },
      { permission: 'default', requestPermission: () => Promise.resolve((FakeNotification.permission = 'granted')) } as { permission: string; requestPermission: () => Promise<string> },
    )
    vi.stubGlobal('Notification', FakeNotification)
    await add('tasks', { title: 'Secret plan', due_on: TODAY })
    await openApp(server, '/tasks/reminders', AMINA)
    await press('Turn on notifications')
    expect(await screen.findByText('Notifications are on in this browser.')).toBeVisible()
    await waitFor(() => expect(sent).toEqual(['1 due today']))
    fireEvent.focus(window)
    await userEvent.click(screen.getByRole('link', { name: 'List' }))
    await press('Edit task: Secret plan')
    await submit('Edit task', { Title: 'Secret plans' }, 'Save task')
    await screen.findByText('Secret plans')
    expect(sent).toHaveLength(1)
    vi.setSystemTime(new Date(2026, 11, 28, 9))
    fireEvent(document, new Event('visibilitychange'))
    await waitFor(() => expect(sent).toEqual(['1 due today', '1 overdue']))
    await userEvent.click(screen.getByRole('link', { name: 'Reminders' }))
    await press('Turn off notifications')
    expect(await screen.findByText('Notifications are off in this browser.')).toBeVisible()
  })

  it('explains blocked and missing notifications', async () => {
    vi.stubGlobal('Notification', { permission: 'denied' })
    const view = await openApp(server, '/tasks/reminders', AMINA)
    expect(await screen.findByText(/^Notifications are blocked/)).toBeVisible()
    expect(screen.queryByRole('button', { name: /notifications/ })).not.toBeInTheDocument()
    view.unmount()
  })
})

describe('privacy, failures and the classic app', () => {
  it('shows nothing of one person to another', async () => {
    const project = await add('projects', { name: 'Private project' })
    const task = await add('tasks', { title: 'Private', due_on: TODAY, project_id: project })
    const first = await openApp(server, `/tasks/item/${task}`, AMINA)
    await userEvent.upload(within(await card('Attachments')).getByLabelText('Attach files'), new File(['x'], 'private.txt'))
    await screen.findByText('private.txt')
    first.unmount()
    await closeApps()
    const { router, client } = await openApp(server, `/tasks/item/${task}`, RAFI)
    expect(await screen.findByText('Task not found')).toBeVisible()
    for (const [path, text] of [['/tasks', 'No tasks yet'], ['/tasks/projects', 'No projects yet'], [`/tasks/projects/${project}`, 'Project not found'], ['/tasks/reports', 'No projects yet.']] as const) {
      await visit(router, path)
      expect(await screen.findByText(text)).toBeVisible()
      expect(document.body).not.toHaveTextContent(/private/i)
    }
    expect(screen.queryByText(/need attention/)).not.toBeInTheDocument()
    const [file] = await rows('select name from storage.objects')
    const files = client.storage.from('attachments')
    expect((await files.download(String(file?.name))).error).toBeTruthy()
    await files.remove([String(file?.name)])
    expect(server.files.size).toBe(1)
  })

  it('shows an error with a way to retry, and keeps what was typed', async () => {
    const { router } = await openApp(server, '/settings', AMINA)
    server.auth.state.offline = true
    await visit(router, '/tasks')
    expect(await screen.findByRole('alert', undefined, RETRIES)).toHaveTextContent('could not reach the server')
    server.auth.state.offline = false
    await press('Try again')
    await press('Add task')
    const box = await dialog('Add task')
    await userEvent.type(within(box).getByLabelText('Title'), 'Typed')
    await rows("alter table public.tasks add constraint broken check (title <> 'Typed')")
    await press('Save task', box)
    expect(await within(box).findByRole('alert')).toHaveTextContent('One of the values is not allowed')
    expect(within(box).getByLabelText('Title')).toHaveValue('Typed')
    await rows('alter table public.tasks drop constraint broken')
    await press('Save task', box)
    expect(await screen.findByRole('link', { name: 'Typed' })).toBeVisible()
  })

  it('keeps classic tasks viewable, and asks visitors to sign in for the rest', async () => {
    localStorage.setItem('lifeos-data-v1', JSON.stringify({ tasks: [{ title: 'Classic task' }] }))
    const first = await openApp(server, '/tasks')
    expect(await screen.findByText('Classic task')).toBeVisible()
    first.unmount()
    const second = await openApp(server, '/tasks', AMINA)
    await userEvent.click(await screen.findByRole('link', { name: 'View them' }))
    expect(await screen.findByText('Classic task')).toBeVisible()
    second.unmount()
    await closeApps()
    const { router } = await openApp(server, '/tasks/board')
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
  })
})
