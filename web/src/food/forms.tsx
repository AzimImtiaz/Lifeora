import { useId, useState, type FormEvent, type ReactNode } from 'react'
import { Field, Form, Select, TextArea, type Errors } from '../components/form'
import { attempt } from '../lib/useRemote'
import type { EntryInput, Food, FoodInput, MealType, Nutrients, PlannedInput, PlanItemInput, Portion, WaterInput, WaterLog } from './api'
import { useFood } from './FoodLayout'
import { EMPTY_BASE, MEALS, MEAL_KEYS, NUTRIENTS, NUTRIENT_KEYS, baseOfFood, baseOfPortion, currentTime, formatValue, readNutrients, readQuantity, timesQuantity, usualMeal, type Base } from './shared'
import { numberIn } from '../lib/numbers'

function NutrientFields({ values, estimated, errors }: { values: Nutrients; estimated: boolean; errors: Errors }) {
  return (
    <fieldset className="nutrients">
      <legend>Values for one serving</legend>
      <p className="muted">Copy them from the label. Leave a field empty when you do not know it.</p>
      <div className="nutrient-grid">
        {NUTRIENT_KEYS.map((key) => (
          <Field key={key} label={`${NUTRIENTS[key].label} (${NUTRIENTS[key].unit})`} name={key} inputMode="decimal" autoComplete="off" maxLength={8} defaultValue={values[key] ?? ''} error={errors[key]} />
        ))}
      </div>
      <Check name="estimated" label="These values are estimates" checked={estimated} />
    </fieldset>
  )
}

function Check({ name, label, checked = false }: { name: string; label: string; checked?: boolean }) {
  return (
    <label className="check-line">
      <input type="checkbox" name={name} defaultChecked={checked} />
      {label}
    </label>
  )
}

function MealSelect({ value }: { value: MealType | null }) {
  return (
    <Select label="Meal" name="meal_type" defaultValue={value ?? ''}>
      {value === null && <option value="">Not set</option>}
      {MEAL_KEYS.map((key) => (
        <option key={key} value={key}>
          {MEALS[key]}
        </option>
      ))}
    </Select>
  )
}

export function FoodForm({ food, onSave }: { food?: Food; onSave: (input: FoodInput) => Promise<void> }) {
  const { data } = useFood()
  const list = useId()
  return (
    <Form
      submitLabel="Save food"
      validate={(v) => ({ name: v.name?.trim() ? undefined : 'Enter a name.', ...readNutrients(v).errors })}
      onSubmit={(v) =>
        attempt(() =>
          onSave({
            ...readNutrients(v).values,
            name: v.name?.trim() ?? '',
            category: v.category?.trim() || null,
            serving: v.serving?.trim() || null,
            estimated: v.estimated === 'on',
            favorite: v.favorite === 'on',
            notes: v.notes?.trim() ?? '',
          }),
        )
      }
    >
      {(errors) => (
        <>
          <Field label="Name" name="name" maxLength={200} defaultValue={food?.name} error={errors.name} />
          <Field label="Category" name="category" maxLength={200} list={list} defaultValue={food?.category ?? ''} />
          <datalist id={list}>
            {[...new Set(data.foods.flatMap((item) => item.category ?? []))].map((category) => (
              <option key={category} value={category} />
            ))}
          </datalist>
          <Field label="Serving size" name="serving" maxLength={200} defaultValue={food?.serving ?? ''} placeholder="1 cup, 100 g" />
          <NutrientFields values={food ?? EMPTY_BASE} estimated={food?.estimated ?? false} errors={errors} />
          <Check name="favorite" label="Favorite" checked={food?.favorite} />
          <TextArea label="Notes" name="notes" maxLength={5000} defaultValue={food?.notes} />
        </>
      )}
    </Form>
  )
}

interface PortionFormProps {
  /** The entry being changed. */
  row?: Portion
  /** A saved food to start from. */
  food?: Food
  meal?: MealType
  /** Fields that say when, and their check. */
  when: (errors: Errors) => ReactNode
  validate?: (values: Record<string, string>) => Errors
  onSave: (input: Portion, typed: Record<string, string>) => Promise<void>
}

/** The fields shared by the diary, the planner and meal plans. */
function PortionForm({ row, food, meal, when, validate, onSave }: PortionFormProps) {
  const { api, data, refresh } = useFood()
  const [base, setBase] = useState<Base>(() => (row ? baseOfPortion(row) : food ? baseOfFood(food) : EMPTY_BASE))
  const [picked, setPicked] = useState(0)
  const [total, setTotal] = useState<string>()
  const [mealType] = useState(() => (row ? row.meal_type : (meal ?? usualMeal())))
  const showTotal = (event: FormEvent<HTMLElement>) => {
    const form = event.currentTarget.closest('form')
    if (!form) return
    const read = (name: string) => form.querySelector<HTMLInputElement>(`[name="${name}"]`)?.value ?? ''
    const quantity = readQuantity(read('quantity'))
    const calories = readNutrients({ calories: read('calories') }).values.calories
    setTotal(quantity && calories !== null ? `Total: ${formatValue('calories', calories * quantity)}` : undefined)
  }
  const pick = (id: string) => {
    const chosen = data.foods.find((item) => item.id === id)
    setBase(chosen ? baseOfFood(chosen) : EMPTY_BASE)
    setPicked(picked + 1)
    setTotal(undefined)
  }
  const [favorites, others] = [true, false].map((favorite) => data.foods.filter((item) => item.favorite === favorite))
  const choices = (label: string, foods: Food[] = []) =>
    foods.length > 0 && (
      <optgroup label={label}>
        {foods.map((item) => (
          <option key={item.id} value={item.id}>
            {item.name}
          </option>
        ))}
      </optgroup>
    )
  return (
    <Form
      submitLabel="Save"
      validate={(v) => ({
        name: v.name?.trim() ? undefined : 'Enter a name.',
        quantity: readQuantity(v.quantity) ? undefined : 'Enter a number above 0 and up to 1,000, with at most 2 decimals.',
        ...readNutrients(v).errors,
        ...validate?.(v),
      })}
      onSubmit={(v) =>
        attempt(async () => {
          const name = v.name?.trim() ?? ''
          const quantity = readQuantity(v.quantity) ?? 1
          const { values } = readNutrients(v)
          const about = { name, serving: v.serving?.trim() || null, estimated: v.estimated === 'on' }
          const saved = v.save_food === 'on' ? await api.addFood({ ...values, ...about, category: null, favorite: false, notes: '' }) : null
          try {
            await onSave({ ...timesQuantity(values, quantity), ...about, quantity, food_id: saved ?? base.food_id, meal_type: (v.meal_type || null) as MealType | null, notes: v.notes?.trim() ?? '' }, v)
          } catch (error) {
            // So that trying again does not report the food as a duplicate.
            if (saved) await api.removeFood(saved).catch(() => undefined)
            throw error
          }
          if (saved) refresh()
        })
      }
    >
      {(errors) => (
        <>
          {data.foods.length > 0 && (
            <Select label="Saved food" value={data.foods.some((item) => item.id === base.food_id) ? (base.food_id ?? '') : ''} onChange={(event) => pick(event.target.value)}>
              <option value="">None, enter it below</option>
              {choices('Favorites', favorites)}
              {choices('My foods', others)}
            </Select>
          )}
          <div className="form" key={picked} onInput={showTotal}>
            <Field label="Food" name="name" maxLength={200} defaultValue={base.name} error={errors.name} />
            <div className="field-pair">
              <Field label="Serving size" name="serving" maxLength={200} defaultValue={base.serving} placeholder="1 cup, 100 g" />
              <Field label="Quantity" name="quantity" inputMode="decimal" autoComplete="off" maxLength={7} defaultValue={row?.quantity ?? 1} error={errors.quantity} hint={total} />
            </div>
            <NutrientFields values={base} estimated={base.estimated} errors={errors} />
            {!base.food_id && <Check name="save_food" label="Also save to my foods" />}
          </div>
          <MealSelect value={mealType} />
          {when(errors)}
          <TextArea label="Notes" name="notes" maxLength={5000} defaultValue={row?.notes} />
        </>
      )}
    </Form>
  )
}

export function EntryForm({ entry, day, today, onSave, ...rest }: { entry?: EntryInput; food?: Food; meal?: MealType; day: string; today: string; onSave: (input: EntryInput) => Promise<void> }) {
  const [time] = useState(() => (entry ? entry.eaten_at : currentTime(day, today)))
  return (
    <PortionForm
      {...rest}
      row={entry}
      validate={(v) => ({ eaten_on: !v.eaten_on ? 'Choose a date.' : v.eaten_on > today ? 'Choose today or an earlier day.' : undefined })}
      when={(errors) => (
        <div className="field-pair">
          <Field label="Date" name="eaten_on" type="date" max={today} defaultValue={entry?.eaten_on ?? day} error={errors.eaten_on} />
          <Field label="Time" name="eaten_at" type="time" defaultValue={time?.slice(0, 5) ?? ''} />
        </div>
      )}
      onSave={(input, v) => onSave({ ...input, eaten_on: v.eaten_on ?? day, eaten_at: v.eaten_at || null })}
    />
  )
}

export function PlannedForm({ planned, day, onSave }: { planned?: PlannedInput; day: string; onSave: (input: PlannedInput) => Promise<void> }) {
  return (
    <PortionForm
      row={planned}
      validate={(v) => ({ planned_on: v.planned_on ? undefined : 'Choose a date.' })}
      when={(errors) => <Field label="Date" name="planned_on" type="date" defaultValue={planned?.planned_on ?? day} error={errors.planned_on} />}
      onSave={(input, v) => onSave({ ...input, planned_on: v.planned_on ?? day })}
    />
  )
}

export function PlanItemForm({ item, day, onSave }: { item?: PlanItemInput; day: number; onSave: (input: PlanItemInput) => Promise<void> }) {
  return (
    <PortionForm
      row={item}
      when={() => (
        <Select label="Day" name="day" defaultValue={item?.day ?? day}>
          {[1, 2, 3, 4, 5, 6, 7].map((number) => (
            <option key={number} value={number}>
              {`Day ${number}`}
            </option>
          ))}
        </Select>
      )}
      onSave={(input, v) => onSave({ ...input, day: Number(v.day) })}
    />
  )
}

const AMOUNT = { max: 10_000, decimals: 0 }
export function WaterForm({ log, day, today, onSave }: { log?: WaterLog; day: string; today: string; onSave: (input: WaterInput) => Promise<void> }) {
  const [time] = useState(() => (log ? log.drunk_at : currentTime(day, today)))
  return (
    <Form
      submitLabel="Save water"
      validate={(v) => ({
        amount_ml: numberIn(v.amount_ml ?? '', AMOUNT) ? undefined : 'Enter whole millilitres, up to 10,000.',
        drunk_on: !v.drunk_on ? 'Choose a date.' : v.drunk_on > today ? 'Choose today or an earlier day.' : undefined,
      })}
      onSubmit={(v) => attempt(() => onSave({ amount_ml: numberIn(v.amount_ml ?? '', AMOUNT) ?? 0, drunk_on: v.drunk_on ?? day, drunk_at: v.drunk_at || null }))}
    >
      {(errors) => (
        <>
          <Field label="Amount (ml)" name="amount_ml" inputMode="numeric" autoComplete="off" maxLength={6} defaultValue={log?.amount_ml} error={errors.amount_ml} />
          <Field label="Date" name="drunk_on" type="date" max={today} defaultValue={log?.drunk_on ?? day} error={errors.drunk_on} />
          <Field label="Time" name="drunk_at" type="time" defaultValue={time?.slice(0, 5) ?? ''} />
        </>
      )}
    </Form>
  )
}

export function MealPlanForm({ plan, onSave }: { plan?: { name: string; notes: string }; onSave: (input: { name: string; notes: string }) => Promise<void> }) {
  return (
    <Form submitLabel="Save meal plan" validate={(v) => ({ name: v.name?.trim() ? undefined : 'Enter a name.' })} onSubmit={(v) => attempt(() => onSave({ name: v.name?.trim() ?? '', notes: v.notes?.trim() ?? '' }))}>
      {(errors) => (
        <>
          <Field label="Name" name="name" maxLength={200} defaultValue={plan?.name} error={errors.name} />
          <TextArea label="Notes" name="notes" maxLength={5000} defaultValue={plan?.notes} />
        </>
      )}
    </Form>
  )
}
