import { formatNumber, localTime } from '../lib/format'
import { numberIn } from '../lib/numbers'
import type { DayTotals, Food, MealType, Nutrient, Nutrients, PlannedInput, PlanItem, Portion, TargetKey } from './api'

export const MEALS: Record<MealType, string> = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snacks' }
export const MEAL_KEYS = Object.keys(MEALS) as MealType[]
export const mealName = (type: MealType | null) => (type ? MEALS[type] : 'Meal not set')

export const NUTRIENTS: Record<Nutrient, { label: string; unit: string }> = {
  calories: { label: 'Calories', unit: 'kcal' },
  protein_g: { label: 'Protein', unit: 'g' },
  carbs_g: { label: 'Carbohydrates', unit: 'g' },
  fat_g: { label: 'Fat', unit: 'g' },
  fiber_g: { label: 'Fiber', unit: 'g' },
}
export const NUTRIENT_KEYS = Object.keys(NUTRIENTS) as Nutrient[]
export const TARGETS: Record<TargetKey, { label: string; unit: string }> = { ...NUTRIENTS, water_ml: { label: 'Water', unit: 'ml' } }
export const TARGET_KEYS = Object.keys(TARGETS) as TargetKey[]

const NOTHING: Nutrients = { calories: null, protein_g: null, carbs_g: null, fat_g: null, fiber_g: null }
const round = (value: number, decimals: number) => Number(value.toFixed(decimals))
const nutrients = (value: (key: Nutrient) => number | null) => Object.fromEntries(NUTRIENT_KEYS.map((key) => [key, value(key)])) as Nutrients

/** Adds up what is known. A nutrient that no row has stays unknown. */
export function totalOf(rows: Nutrients[]): Nutrients {
  return nutrients((key) => {
    const known = rows.flatMap((row) => row[key] ?? [])
    return known.length ? round(known.reduce((total, value) => total + value, 0), 3) : null
  })
}

/** The mean of the days on which the value is known. */
export function averageOf(days: DayTotals[], key: TargetKey) {
  const known = days.flatMap((day) => day[key] ?? [])
  return known.length ? known.reduce((total, value) => total + value, 0) / known.length : null
}

export const formatWater = (ml: number) => (ml >= 1000 ? `${formatNumber(ml / 1000)} L` : `${formatNumber(ml)} ml`)
export const formatValue = (key: TargetKey, value: number | null) => (value === null ? 'Not recorded' : key === 'water_ml' ? formatWater(value) : `${formatNumber(key === 'calories' ? Math.round(value) : round(value, 1))} ${TARGETS[key].unit}`)

export function describe(row: Portion, short = false) {
  const amount = [row.quantity !== 1 && `${formatNumber(row.quantity)} ×`, row.serving ?? (row.quantity !== 1 && 'serving')].filter(Boolean).join(' ')
  const values = NUTRIENT_KEYS.flatMap((key) => (row[key] === null || (short && key !== 'calories' && row.calories !== null) ? [] : [key === 'calories' ? formatValue(key, row[key]) : `${NUTRIENTS[key].label} ${formatValue(key, row[key])}`]))
  return [amount, ...(values.length ? values : ['No nutrition values'])].filter(Boolean).join(' · ')
}

/** What is on the form: the values of one serving, before the quantity is applied. */
export interface Base extends Nutrients {
  food_id: string | null
  name: string
  serving: string
  estimated: boolean
}
export const EMPTY_BASE: Base = { ...NOTHING, food_id: null, name: '', serving: '', estimated: false }
export const baseOfFood = (food: Food): Base => ({ ...nutrients((key) => food[key]), food_id: food.id, name: food.name, serving: food.serving ?? '', estimated: food.estimated })
export const baseOfPortion = (row: Portion): Base => ({
  ...nutrients((key) => (row[key] === null ? null : round(row[key] / row.quantity, 1))),
  food_id: row.food_id,
  name: row.name ?? '',
  serving: row.serving ?? '',
  estimated: row.estimated,
})

const VALUE = { max: 9999, decimals: 1, zero: true }
const QUANTITY = { max: 1000, decimals: 2 }
/** The typed values of one serving, and a message for each that cannot be used. */
export function readNutrients(typed: Record<string, string>) {
  const read = NUTRIENT_KEYS.map((key) => [key, numberIn(typed[key] ?? '', VALUE)] as const)
  return {
    values: Object.fromEntries(read.map(([key, value]) => [key, value ?? null])) as Nutrients,
    errors: Object.fromEntries(read.flatMap(([key, value]) => (value === undefined ? [[key, 'Enter a number up to 9,999, with at most 1 decimal.']] : []))),
  }
}
export const readQuantity = (typed: string | undefined) => numberIn(typed ?? '', QUANTITY) ?? undefined
export const timesQuantity = (serving: Nutrients, quantity: number) => nutrients((key) => (serving[key] === null ? null : round(serving[key] * quantity, 3)))

/** The amounts of a planned day copied to a date, without the parts that belong to the plan. */
export const toPlanned = ({ food_id, meal_type, name, serving, quantity, estimated, notes, ...values }: PlanItem, planned_on: string): PlannedInput => ({
  ...nutrients((key) => values[key]),
  food_id,
  meal_type,
  name,
  serving,
  quantity,
  estimated,
  notes,
  planned_on,
})

const now = () => localTime(new Date().toISOString())
export const currentTime = (day: string, today: string) => (day === today ? now() : null)
export function usualMeal(): MealType {
  const time = now()
  return time < '11:00' ? 'breakfast' : time < '16:00' ? 'lunch' : time < '18:30' ? 'snack' : 'dinner'
}
export const count = (amount: number, one: string, many = `${one}s`) => `${formatNumber(amount)} ${amount === 1 ? one : many}`

/** Sizes typed as "250, 500"; undefined when one cannot be used. */
export function readSizes(typed: string) {
  const sizes = typed.split(/[\s,;]+/).filter(Boolean).map((size) => numberIn(size, { max: 10_000, decimals: 0 }))
  const good = [...new Set(sizes.filter((size) => typeof size === 'number'))].sort((a, b) => a - b)
  return sizes.includes(undefined) || !good.length || good.length > 6 ? undefined : good
}

/** Splits rows by meal, in the order of a day. Rows without a meal come last. */
export const byMeal = <T extends { meal_type: MealType | null }>(rows: T[]) => [...MEAL_KEYS, null].map((meal) => ({ meal, rows: rows.filter((row) => row.meal_type === meal) }))
