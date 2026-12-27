import { describe, expect, it } from 'vitest'
import type { Task } from './api'
import { belongs, dueText, matches, NO_FILTERS, parseTags, progressOf, remindersOf, reminderText, sortTasks } from './shared'

const TODAY = '2026-12-31'
const task = (values: Partial<Task>): Task => ({
  id: '1', title: 'Task', notes: '', project_id: null, category: null, tags: [], priority: 'normal', status: 'todo', start_on: null, due_on: null, completed_on: null, created_at: '2026-12-01T00:00:00Z', ...values,
})

describe('views', () => {
  it('sorts tasks into today, upcoming, overdue and completed', () => {
    const cases: [Partial<Task>, string[]][] = [
      [{}, []],
      [{ due_on: TODAY }, ['today']],
      [{ start_on: TODAY, due_on: '2027-01-02' }, ['today', 'upcoming']],
      [{ due_on: '2027-01-01' }, ['upcoming']],
      [{ start_on: '2027-01-01' }, ['upcoming']],
      [{ due_on: '2026-12-30' }, ['overdue']],
      [{ due_on: '2026-12-30', status: 'done' }, ['done']],
    ]
    for (const [values, expected] of cases) expect((['today', 'upcoming', 'overdue', 'done'] as const).filter((shown) => belongs(task(values), shown, TODAY))).toEqual(expected)
  })

  it('describes due dates across a year end', () => {
    expect(['2026-12-30', TODAY, '2027-01-01', '2027-01-05', null].map((due_on) => dueText(task({ due_on }), TODAY))).toEqual([
      'Overdue, was due 30 Dec 2026', 'Due today', 'Due tomorrow', 'Due 5 Jan 2027', 'No due date',
    ])
  })

  it('puts open tasks first, by due date or priority, without a date last', () => {
    const tasks = [
      task({ title: 'done', status: 'done', completed_on: TODAY }), task({ title: 'undated', priority: 'urgent' }),
      task({ title: 'later', due_on: '2027-01-05', priority: 'high' }), task({ title: 'soon', due_on: TODAY, priority: 'low' }),
    ]
    expect(sortTasks(tasks, 'due').map((item) => item.title)).toEqual(['soon', 'later', 'undated', 'done'])
    expect(sortTasks(tasks, 'priority').map((item) => item.title)).toEqual(['undated', 'later', 'soon', 'done'])
  })

  it('searches text and combines filters', () => {
    const item = task({ title: 'Buy cable', category: 'Lab', tags: ['Shop'], project_id: 'p', priority: 'high' })
    const projects = [{ id: 'p', name: 'Robot', description: '', status: 'active' as const, due_on: null }]
    for (const search of ['CABLE', 'shop', 'robot', ' lab ']) expect(matches(item, { ...NO_FILTERS, search }, projects)).toBe(true)
    expect(matches(item, { ...NO_FILTERS, project: 'p', priority: 'high', category: 'Lab', tag: 'Shop' }, projects)).toBe(true)
    expect(matches(item, { ...NO_FILTERS, project: 'none' }, projects)).toBe(false)
    expect(matches(item, { ...NO_FILTERS, search: 'cable', priority: 'low' }, projects)).toBe(false)
  })
})

it('cleans up tags', () => {
  expect(parseTags(' #home, Work,, work ,  ##deep focus ')).toEqual(['home', 'Work', 'deep focus'])
  expect(parseTags('')).toEqual([])
})

it('counts progress, also without tasks', () => {
  expect(progressOf([task({ status: 'done' }), task({}), task({})])).toEqual({ total: 3, done: 1, percent: 33 })
  expect(progressOf([]).percent).toBe(0)
})

it('reminds only within the chosen settings', () => {
  const tasks = ['2026-12-01', TODAY, '2027-01-01', '2027-01-02', null].map((due_on) => task({ due_on }))
  tasks.push(task({ due_on: TODAY, status: 'done' }))
  expect(reminderText(remindersOf(tasks, { remind_days_before: 1, remind_overdue: true }, TODAY))).toBe('1 overdue, 1 due today, 1 due soon')
  expect(remindersOf(tasks, { remind_days_before: 0, remind_overdue: false }, TODAY)).toEqual({ overdue: 0, today: 1, soon: 0, total: 1 })
})
