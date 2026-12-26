import { describe, expect, it } from 'vitest'
import { dayScore, monthTotals, openTasks, parseClassic } from './classic'

const read = (value: unknown) => {
  const result = parseClassic(JSON.stringify(value))
  if (result.status !== 'ready') throw new Error(`Expected data, got ${result.status}`)
  return result.data
}

describe('parseClassic', () => {
  it('tells missing data from unreadable data', () => {
    expect(parseClassic(null).status).toBe('empty')
    expect(parseClassic('{"entries":[],"transactions":[]}').status).toBe('empty')
    expect(parseClassic('{broken').status).toBe('unreadable')
    expect(parseClassic('[1]').status).toBe('unreadable')
  })

  it('reads the original one-entry-per-day format', () => {
    const [day] = read({ entries: [{ date: '2026-12-20', subject: 'Circuits', studyHours: 2, studyNotes: 'Ch 1' }] }).days
    expect(day?.items.study).toEqual([{ id: 'studySessions-2026-12-20-0', title: 'Circuits', detail: '2 h · Ch 1' }])
    expect(day?.items.food).toEqual([])
  })

  it('reads several sessions per day', () => {
    const [day] = read({
      entries: [{ date: '2026-12-20', subject: 'A, B', studyHours: 3, studySessions: [{ subject: 'A', studyHours: 1 }, { subject: 'B', studyHours: 2 }] }],
    }).days
    expect(day?.studyHours).toBe(3)
    expect(day?.items.study.map((item) => item.title)).toEqual(['A', 'B'])
  })

  it('leaves out damaged records and keeps the good ones', () => {
    const data = read({
      entries: [null, { studyHours: 1 }, { date: '2026-02-31' }, { date: '2026-12-01', studyHours: 'abc', habits: [0, 9, 'x'] }],
      transactions: [null, { date: '2026-12-01', type: 'Gift', amount: 5 }, { date: '2026-12-01', type: 'Expense', amount: -5 }, { date: '2026-12-01', type: 'Expense', amount: 5 }],
      tasks: [{ title: ' ' }, { title: 'Real' }],
      goals: { study: 0 },
    })
    expect(data.days).toHaveLength(1)
    expect(data.days[0]).toMatchObject({ studyHours: 0, habits: [0] })
    expect(data.transactions).toHaveLength(1)
    expect(data.tasks).toHaveLength(1)
    expect(data.goals.study).toBe(4)
  })
})

it('scores a day like the classic app', () => {
  const data = read({ entries: [{ date: '2026-12-20', gymDone: true, calories: 1400, protein: 60, water: 1.25, studyHours: 2, researchMinutes: 90 }] })
  const [day] = data.days
  expect(day && dayScore(day, data.goals)).toBe(75) // (100 + 50 + 50 + 100) / 4
})

it('totals one month only', () => {
  const t = (date: string, type: string, amount: number) => ({ date, type, amount, category: 'x' })
  const data = read({ transactions: [t('2026-12-01', 'Income', 1000), t('2026-12-31', 'Expense', 250), t('2026-11-30', 'Expense', 999)] })
  expect(monthTotals(data, '2026-12')).toEqual({ income: 1000, spent: 250, net: 750 })
})

it('orders open tasks by deadline, undated last', () => {
  const data = read({ tasks: [{ title: 'none' }, { title: 'later', due: '2026-12-30' }, { title: 'done', due: '2026-01-01', done: true }, { title: 'soon', due: '2026-12-28' }] })
  expect(openTasks(data).map((task) => task.title)).toEqual(['soon', 'later', 'none'])
})
