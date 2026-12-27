import { describe, expect, it } from 'vitest'
import { bucketsOf, dayCount, monthGrid, rangeOf } from './period'

describe('periods', () => {
  it.each([
    ['day', '2028-02-29', 1, 0, '2028-03-01', '2028-03-01'],
    ['week', '2026-12-27', 0, 0, '2026-12-27', '2027-01-02'],
    ['week', '2026-12-27', 0, 1, '2026-12-21', '2026-12-27'],
    ['week', '2026-12-27', -1, 6, '2026-12-19', '2026-12-25'],
    ['month', '2027-01-31', 1, 0, '2027-02-01', '2027-02-28'],
    ['month', '2027-01-31', -1, 0, '2026-12-01', '2026-12-31'],
    ['year', '2028-02-29', -1, 0, '2027-01-01', '2027-12-31'],
  ] as const)('%s of %s moved by %i, weeks from day %i', (period, day, offset, weekStart, from, to) => {
    expect(rangeOf(period, day, weekStart, offset)).toEqual({ from, to })
  })
  it('has a slot for every day or month', () => {
    expect(bucketsOf('month', { from: '2028-02-01', to: '2028-02-29' })).toHaveLength(29)
    expect(bucketsOf('week', { from: '2026-12-27', to: '2027-01-02' }).map((b) => b.label)).toEqual(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'])
    expect(bucketsOf('year', { from: '2026-01-01', to: '2026-12-31' }).at(-1)).toEqual({ key: '2026-12-01', label: 'Dec' })
  })
})

describe('calendar', () => {
  it('covers whole weeks around a month', () => {
    expect(monthGrid('2026-12-15', 0)).toEqual({ from: '2026-11-29', to: '2027-01-02' })
    expect(monthGrid('2027-02-10', 1)).toEqual({ from: '2027-02-01', to: '2027-02-28' })
  })
  it('counts days across a year end and backwards', () => {
    expect(dayCount('2026-12-27', '2027-01-08')).toBe(12)
    expect(dayCount('2026-12-27', '2026-12-26')).toBe(-1)
  })
})
