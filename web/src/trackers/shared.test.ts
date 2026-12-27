import { describe, expect, it } from 'vitest'
import { figuresOf, goalProgress, nextOn } from './shared'

describe('when a tracker expects its next record', () => {
  it.each([
    ['daily', null, '2026-12-27', '2026-12-28'],
    ['weekly', null, '2026-12-27', '2027-01-03'],
    ['custom', 3, '2026-12-30', '2027-01-02'],
    ['monthly', null, '2026-12-15', '2027-01-15'],
    ['monthly', null, '2027-01-31', '2027-02-28'],
  ] as const)('%s', (frequency, every_days, last_on, next) => expect(nextOn({ frequency, every_days, last_on }, '2026-12-27')).toBe(next))
  it('is today without any record', () => expect(nextOn({ frequency: 'weekly', every_days: null, last_on: null }, '2026-12-27')).toBe('2026-12-27'))
})

const record = (recorded_on: string, value: number) => ({ id: recorded_on + value, recorded_on, data: { f: value } })
it('adds up decimals without drift and skips records without a value', () => {
  const field = { id: 'f', type: 'number' as const, label: '', required: false, unit: null, options: [], position: 0, archived: false }
  expect(figuresOf([record('2026-01-01', 0.1), record('2026-01-02', 0.2), { id: 'x', recorded_on: '2026-01-03', data: {} }], field)).toMatchObject({ count: 2, total: 0.3 })
  expect(figuresOf([], field)).toBeNull()
})
it('measures goals over their own period only', () => {
  const records = [record('2026-12-27', 5), record('2026-12-26', 7), record('2026-11-30', 9)]
  const goal = { id: 'g', title: '', metric: 'total' as const, tracker_field_id: 'f', target: 10, starts_on: '2026-12-01' }
  const value = (period: 'once' | 'daily' | 'weekly' | 'monthly' | 'yearly') => goalProgress({ ...goal, period }, records, '2026-12-27', 0).value
  expect([value('daily'), value('weekly'), value('monthly'), value('yearly'), value('once')]).toEqual([5, 5, 12, 21, 12])
  expect(goalProgress({ ...goal, period: 'monthly' }, records, '2026-12-27', 0).percent).toBe(100)
})
