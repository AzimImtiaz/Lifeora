import { afterEach, expect, it, vi } from 'vitest'
import type { DayTotals, Portion } from './api'
import { averageOf, baseOfPortion, currentTime, describe, formatValue, readNutrients, readQuantity, readSizes, timesQuantity, toPlanned, totalOf, usualMeal } from './shared'

const none = { calories: null, protein_g: null, carbs_g: null, fat_g: null, fiber_g: null }
const portion = (values: Partial<Portion>): Portion => ({ ...none, food_id: null, meal_type: 'lunch', name: 'Rice', serving: null, quantity: 1, estimated: false, notes: '', ...values })
afterEach(() => vi.useRealTimers())

it('keeps an unknown value apart from zero', () => {
  expect(totalOf([{ ...none, calories: 0.1 }, { ...none, calories: 0.2, fat_g: 0 }, none])).toEqual({ ...none, calories: 0.3, fat_g: 0 })
  expect(readNutrients({ calories: '0', protein_g: '', carbs_g: '12,5' })).toEqual({ values: { ...none, calories: 0, carbs_g: 12.5 }, errors: {} })
  expect(Object.keys(readNutrients({ calories: '-1', fat_g: 'x', fiber_g: '1.25', protein_g: '10000' }).errors)).toEqual(['calories', 'protein_g', 'fat_g', 'fiber_g'])
  expect(formatValue('calories', null)).toBe('Not recorded')
  expect(formatValue('calories', 0)).toBe('0 kcal')
})

it('averages only days on which the value is known', () => {
  const days = [{ calories: 1000 }, { calories: null }, { calories: 2000 }] as DayTotals[]
  expect(averageOf(days, 'calories')).toBe(1500)
  expect(averageOf(days, 'water_ml')).toBeNull()
})

it('multiplies one serving by the quantity and gets it back for editing', () => {
  for (const [calories, quantity] of [[130.5, 1.25], [0.1, 0.33], [999.9, 7], [9999, 1000], [33.3, 0.01]] as const) {
    const total = timesQuantity({ ...none, calories }, quantity)
    expect(baseOfPortion(portion({ ...total, quantity })).calories).toBe(calories)
    expect(total.calories).toBeLessThanOrEqual(9_999_999.999)
  }
  expect(timesQuantity(none, 2)).toEqual(none)
  expect(['', '0', '1001', '1.234', 'x', '0.5', '1,5'].map(readQuantity)).toEqual([undefined, undefined, undefined, undefined, undefined, 0.5, 1.5])
})

it('describes an amount with its values', () => {
  expect(describe(portion({ quantity: 2, serving: '1 cup', calories: 260, protein_g: 5.4 }))).toBe('2 × 1 cup · 260 kcal · Protein 5.4 g')
  expect(describe(portion({ quantity: 1.5 }))).toBe('1.5 × serving · No nutrition values')
  expect(describe(portion({}))).toBe('No nutrition values')
  expect([999, 1000, 2250].map((ml) => formatValue('water_ml', ml))).toEqual(['999 ml', '1 L', '2.25 L'])
})

it('copies a meal plan item to a date without its plan', () => {
  expect(toPlanned({ ...portion({ calories: 5 }), id: 'x', plan_id: 'p', day: 3 }, '2026-12-29')).toEqual({ ...portion({ calories: 5 }), planned_on: '2026-12-29' })
})

it('reads water sizes', () => {
  expect(readSizes('500, 250 250;330')).toEqual([250, 330, 500])
  for (const typed of ['', '0', 'a', '250, -1', '10001', '1 2 3 4 5 6 7']) expect(readSizes(typed)).toBeUndefined()
})

it('suggests the meal and time from the clock', () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  const at = (hour: number) => (vi.setSystemTime(new Date(2026, 11, 27, hour, 5)), usualMeal())
  expect([8, 13, 17, 20].map(at)).toEqual(['breakfast', 'lunch', 'snack', 'dinner'])
  expect(currentTime('2026-12-27', '2026-12-27')).toBe('20:05')
  expect(currentTime('2026-12-26', '2026-12-27')).toBeNull()
})
