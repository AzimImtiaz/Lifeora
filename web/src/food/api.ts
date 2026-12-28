import type { SupabaseClient } from '@supabase/supabase-js'
import { all, check } from '../lib/database'
import { addOrWait } from '../lib/waiting'

export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack'
export type Nutrient = 'calories' | 'protein_g' | 'carbs_g' | 'fat_g' | 'fiber_g'
/** null means nobody entered it, which is not the same as 0. */
export type Nutrients = Record<Nutrient, number | null>

/** A saved food. Its values are for one serving. */
export interface FoodInput extends Nutrients {
  name: string
  category: string | null
  serving: string | null
  estimated: boolean
  favorite: boolean
  notes: string
}
export interface Food extends FoodInput {
  id: string
}
/** Food in the diary, the planner or a meal plan. Its values are totals for the whole quantity. */
export interface Portion extends Nutrients {
  food_id: string | null
  meal_type: MealType | null
  name: string | null
  serving: string | null
  quantity: number
  estimated: boolean
  notes: string
}
export interface EntryInput extends Portion {
  eaten_on: string
  eaten_at: string | null
}
export interface Entry extends EntryInput {
  id: string
  planned_id: string | null
}
export interface PlannedInput extends Portion {
  planned_on: string
}
export interface Planned extends PlannedInput {
  id: string
  /** The diary entry made from it. */
  eaten_id: string | null
}
export interface PlanItemInput extends Portion {
  day: number
}
export interface PlanItem extends PlanItemInput {
  id: string
  plan_id: string
}
export interface MealPlan {
  id: string
  name: string
  notes: string
  items: PlanItem[]
}
export interface WaterInput {
  drunk_on: string
  drunk_at: string | null
  amount_ml: number
}
export interface WaterLog extends WaterInput {
  id: string
}
/** Everything recorded on one day, added up. */
export interface DayTotals extends Nutrients {
  day: string
  entries: number
  water_ml: number | null
  estimates: number
  /** Entries without calories. */
  unknown: number
}
export type TargetKey = Nutrient | 'water_ml'
export type Targets = Partial<Record<TargetKey, number>>

const VALUES = 'calories, protein_g, carbs_g, fat_g, fiber_g'
const PORTION = `food_id, meal_type, name, serving, quantity, ${VALUES}, estimated, notes`

/** All reads and writes for Food. The database limits every one of them to the signed-in user. */
export function createFoodApi(client: SupabaseClient, userId: string) {
  const table = (name: string) => client.from(name)
  const add = async (name: string, input: object, duplicate?: string) => void check(await table(name).insert(input), duplicate)
  const update = async (name: string, id: string, input: object, duplicate?: string) => void check(await table(name).update(input).eq('id', id), duplicate)
  const remove = async (name: string, id: string) => void check(await table(name).delete().eq('id', id))
  const sameName = 'You already have a food with this name.'

  return {
    profile: async () => check(await table('profiles').select('week_starts_on, water_sizes_ml').single()) as { week_starts_on: number; water_sizes_ml: number[] },
    saveWaterSizes: async (sizes: number[]) => void check(await table('profiles').update({ water_sizes_ml: sizes }).eq('user_id', userId)),

    foods: () => all<Food>((from, to) => table('foods').select(`id, name, category, serving, ${VALUES}, estimated, favorite, notes`).order('name').order('id').range(from, to)),
    addFood: async (input: FoodInput) => (check(await table('foods').insert(input).select('id').single(), sameName) as { id: string }).id,
    updateFood: (id: string, input: Partial<FoodInput>) => update('foods', id, input, sameName),
    removeFood: (id: string) => remove('foods', id),

    entries: (first: string, last: string) =>
      all<Entry>((from, to) =>
        table('meals').select(`id, planned_id, eaten_on, eaten_at, ${PORTION}`).gte('eaten_on', first).lte('eaten_on', last).order('eaten_on', { ascending: false }).order('eaten_at').order('created_at').order('id').range(from, to),
      ),
    addEntry: (input: EntryInput) => addOrWait(client, 'meals', input),
    updateEntry: (id: string, input: EntryInput) => update('meals', id, input),
    removeEntry: (id: string) => remove('meals', id),
    /** Copies a planned meal into the diary. */
    eat: ({ id, planned_on, food_id, meal_type, name, serving, quantity, calories, protein_g, carbs_g, fat_g, fiber_g, estimated, notes }: Planned) =>
      add('meals', { planned_id: id, eaten_on: planned_on, food_id, meal_type, name, serving, quantity, calories, protein_g, carbs_g, fat_g, fiber_g, estimated, notes }, 'This planned meal is already in your diary.'),

    planned: (first: string, last: string) =>
      all<Planned>((from, to) => table('planned_meal_status').select(`id, planned_on, eaten_id, ${PORTION}`).gte('planned_on', first).lte('planned_on', last).order('planned_on').order('created_at').order('id').range(from, to)),
    addPlanned: (input: PlannedInput[]) => add('planned_meals', input),
    updatePlanned: (id: string, input: PlannedInput) => update('planned_meals', id, input),
    removePlanned: (id: string) => remove('planned_meals', id),

    mealPlans: async (): Promise<MealPlan[]> => {
      const [plans, items] = await Promise.all([
        all<Omit<MealPlan, 'items'>>((from, to) => table('meal_plans').select('id, name, notes').order('name').order('id').range(from, to)),
        all<PlanItem>((from, to) => table('meal_plan_items').select(`id, plan_id, day, ${PORTION}`).order('day').order('created_at').order('id').range(from, to)),
      ])
      const byPlan = Map.groupBy(items, (item) => item.plan_id)
      return plans.map((plan) => ({ ...plan, items: byPlan.get(plan.id) ?? [] }))
    },
    addMealPlan: async (input: { name: string; notes: string }) => (check(await table('meal_plans').insert(input).select('id').single()) as { id: string }).id,
    updateMealPlan: (id: string, input: { name: string; notes: string }) => update('meal_plans', id, input),
    removeMealPlan: (id: string) => remove('meal_plans', id),
    saveDaysAsPlan: async (name: string, first: string, last: string) => check(await client.rpc('save_days_as_meal_plan', { plan_name: name, from_day: first, to_day: last })) as string,
    addPlanItem: (plan_id: string, input: PlanItemInput) => add('meal_plan_items', { ...input, plan_id }),
    updatePlanItem: (id: string, input: PlanItemInput) => update('meal_plan_items', id, input),
    removePlanItem: (id: string) => remove('meal_plan_items', id),

    water: (first: string, last: string) =>
      all<WaterLog>((from, to) => table('water_logs').select('id, drunk_on, drunk_at, amount_ml').gte('drunk_on', first).lte('drunk_on', last).order('drunk_on').order('drunk_at').order('created_at').order('id').range(from, to)),
    addWater: (input: WaterInput) => addOrWait(client, 'water_logs', input),
    updateWater: (id: string, input: WaterInput) => update('water_logs', id, input),
    removeWater: (id: string) => remove('water_logs', id),

    days: (first: string, last: string) => all<DayTotals>((from, to) => table('nutrition_days').select(`day, entries, ${VALUES}, water_ml, estimates, unknown`).gte('day', first).lte('day', last).order('day').range(from, to)),

    targets: async (): Promise<Targets> => {
      const rows = check(await table('goals').select('metric, target').eq('module', 'food').eq('period', 'daily').eq('status', 'active')) as { metric: TargetKey; target: number }[]
      return Object.fromEntries(rows.map((row) => [row.metric, row.target]))
    },
    saveTargets: async (targets: Targets) => void check(await client.rpc('save_food_targets', { targets })),
  }
}

export type FoodApi = ReturnType<typeof createFoodApi>
