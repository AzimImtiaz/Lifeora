import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { card, closeApps, dialog, openApp, press, submit, PASSWORD, visit } from './app'
import { ALICE, createDatabase } from './database'
import { createTestServer, type TestServer } from './server'

const AMINA = 'amina@example.test'
const RAFI = 'rafi@example.test'
const TODAY = '2026-12-27'
let server: TestServer
let amina: string
let rafi: string

beforeAll(async () => {
  server = await createTestServer()
  amina = await server.addUser(AMINA, PASSWORD, 'Amina')
  rafi = await server.addUser(RAFI, PASSWORD, 'Rafi')
}, 30_000)
beforeEach(async () => {
  // A Sunday.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 27, 13) })
  await server.database.db.exec("delete from public.meals; delete from public.planned_meals; delete from public.meal_plans; delete from public.foods; delete from public.water_logs; delete from public.goals; update public.profiles set water_sizes_ml = default")
})
afterEach(async () => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  server.auth.state.offline = false
  await closeApps()
})

const rows = async (sql: string) => (await server.database.db.query<Record<string, unknown>>(sql)).rows
const add = (table: string, values: Record<string, unknown>) => server.database.insert(amina, table, values)
const rice = { name: 'Rice', serving: '1 cup', calories: 200, protein_g: 4 }
const items = async (name: string | RegExp) => within(await card(name)).queryAllByRole('listitem').map((item) => item.querySelector('div')?.textContent)
const figure = async (name: string, label: string) => within(await card(name)).getByText(label, { selector: 'dt' }).nextSibling?.textContent
const setDate = (box: HTMLElement, label: string, value: string) => fireEvent.change(within(box).getByLabelText(label), { target: { value } })
const catchDownloads = () => {
  const saved: Blob[] = []
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: (blob: Blob) => (saved.push(blob), 'blob:x'), revokeObjectURL: () => undefined }))
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
  return saved
}

describe('rules in the database', () => {
  it('keeps everything that was saved before the food migration', async () => {
    const { db } = await createDatabase({
      '20261227150000_food_details.sql': `
        insert into public.meals (user_id, eaten_on, calories, protein_g, water_l, notes) values ('${ALICE}', '2026-01-05', 700, 25.5, 1.5, 'Old lunch');
        insert into public.goals (user_id, title, module, metric, target, period) values ('${ALICE}', 'Old goal', 'food', 'calories', 1800, 'daily');`,
    })
    const one = async (sql: string) => (await db.query(sql)).rows
    expect(await one('select calories::float, protein_g::float, water_l::float, notes, quantity::float, name, meal_type, estimated from public.meals')).toEqual([
      { calories: 700, protein_g: 25.5, water_l: 1.5, notes: 'Old lunch', quantity: 1, name: null, meal_type: null, estimated: false },
    ])
    expect(await one('select calories::float, water_ml::float, fat_g, entries::int, unknown::int from public.nutrition_days')).toEqual([{ calories: 700, water_ml: 1500, fat_g: null, entries: 1, unknown: 0 }])
    expect(await one("select metric, amount::float from public.daily_metrics order by metric")).toEqual([{ metric: 'calories', amount: 700 }, { metric: 'protein_g', amount: 25.5 }, { metric: 'water_l', amount: 1.5 }])
    expect(await one('select title, target::int from public.goals')).toEqual([{ title: 'Old goal', target: 1800 }])
    await db.close()
  })

  it("never changes or copies another person's targets or plans", async () => {
    const call = (user: string | null, sql: string) => server.database.as(user, (tx) => tx.query(sql))
    await add('goals', { title: 'Hers', module: 'food', metric: 'calories', target: 1900, period: 'daily' })
    await add('planned_meals', { ...rice, planned_on: TODAY, meal_type: 'lunch' })
    await call(rafi, `select public.save_food_targets('{"calories": 2500}')`)
    await call(rafi, `select public.save_food_targets('{}')`)
    expect(await rows('select user_id, target::int from public.goals')).toEqual([{ user_id: amina, target: 1900 }])
    await expect(call(rafi, `select public.save_days_as_meal_plan('Mine', '${TODAY}', '${TODAY}')`)).rejects.toThrow('There are no planned meals in these days.')
    expect(await rows('select 1 from public.meal_plans')).toEqual([])
    for (const sql of [`select public.save_food_targets('{}')`, `select public.save_days_as_meal_plan('x', '${TODAY}', '${TODAY}')`]) await expect(call(null, sql)).rejects.toThrow(/permission denied/)
  })

  it('refuses impossible values', async () => {
    for (const [table, values] of [
      ['foods', { name: 'x', calories: -1 }], ['meals', { eaten_on: TODAY, fat_g: -1 }], ['meals', { eaten_on: TODAY, quantity: 0 }], ['meals', { eaten_on: TODAY, meal_type: 'brunch' }],
      ['water_logs', { drunk_on: TODAY, amount_ml: 0 }], ['planned_meals', { planned_on: TODAY, meal_type: 'lunch', name: 'x', calories: -1 }],
    ] as const) await expect(add(table, values)).rejects.toThrow(/check constraint/)
    for (const sizes of ['{}', '{0}', '{1,2,3,4,5,6,7}', '{null}']) await expect(rows(`update public.profiles set water_sizes_ml = '${sizes}'`)).rejects.toThrow(/check constraint/)
  })
})

describe('diary and foods', () => {
  it('records food by hand, edits it, and deletes it', async () => {
    await openApp(server, '/food', AMINA)
    await press('Add food')
    const box = await dialog('Add food')
    expect(within(box).getByLabelText('Meal')).toHaveValue('lunch')
    expect(within(box).getByLabelText('Time')).toHaveValue('13:00')
    await userEvent.type(within(box).getByLabelText('Calories (kcal)'), '1.25')
    await press('Save', box)
    expect(within(box).getByText('Enter a name.')).toBeVisible()
    expect(within(box).getByText('Enter a number up to 9,999, with at most 1 decimal.')).toBeVisible()
    setDate(box, 'Date', '2026-12-28')
    await submit('Add food', { Food: 'Rice', 'Serving size': '1 cup', 'Calories (kcal)': '200.5' }, 'Save').catch(() => undefined)
    expect(within(box).getByText('Choose today or an earlier day.')).toBeVisible()
    setDate(box, 'Date', TODAY)
    await submit('Add food', { Quantity: '1.5', 'Protein (g)': '4', 'These values are estimates': 'yes', Notes: 'With salt' }, 'Save')
    expect(await items('Lunch')).toEqual(['Rice Estimate13:00 · 1.5 × 1 cup · 301 kcal · Protein 6 gWith salt'])
    expect(await figure('Daily total', 'Calories')).toBe('301 kcal')
    // What was not entered is not shown as zero.
    expect(await figure('Daily total', 'Fat')).toBe('Not recorded')
    expect(screen.getByText('Includes 1 estimate.')).toBeVisible()
    expect(await rows('select calories::float, quantity::float, fat_g, meal_type, estimated from public.meals')).toEqual([{ calories: 300.75, quantity: 1.5, fat_g: null, meal_type: 'lunch', estimated: true }])

    await press('Edit Rice')
    const edit = await dialog('Edit food')
    expect(within(edit).getByLabelText('Calories (kcal)')).toHaveValue('200.5')
    await submit('Edit food', { Quantity: '2', Meal: 'Dinner' }, 'Save')
    await waitFor(async () => expect(await items('Dinner')).toEqual(['Rice Estimate13:00 · 2 × 1 cup · 401 kcal · Protein 8 gWith salt']))
    await press('Delete Rice')
    await submit('Delete food', {}, 'Delete food')
    await waitFor(async () => expect(await rows('select 1 from public.meals')).toEqual([]))
  })

  it('saves foods, uses them in the diary, and keeps the diary when one is deleted', async () => {
    const { router } = await openApp(server, '/food/foods', AMINA)
    expect(await screen.findByText('No saved foods yet')).toBeVisible()
    await press('Add a food')
    await submit('Add a food', { Name: 'Oat bowl', Category: 'Breakfast', 'Serving size': '1 bowl', 'Calories (kcal)': '350', 'Fiber (g)': '8' }, 'Save food')
    await press('Add a food')
    const again = await dialog('Add a food')
    await userEvent.type(within(again).getByLabelText('Name'), 'Oat bowl')
    await press('Save food', again)
    expect(await within(again).findByRole('alert')).toHaveTextContent('You already have a food with this name.')
    await press('Close', again)
    await press('Favorite: Oat bowl')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Favorite: Oat bowl' })).toHaveAttribute('aria-pressed', 'true'))

    await visit(router, '/food?day=2026-12-26')
    await press('Add Oat bowl')
    await submit('Add food', { Quantity: '2', Meal: 'Breakfast' }, 'Save')
    expect(await items('Breakfast')).toEqual(['Oat bowl2 × 1 bowl · 700 kcal · Fiber 16 g'])
    // Choosing a saved food fills the form, and a new one can be saved on the way.
    await press('Add to Snacks')
    const box = await dialog('Add food')
    await userEvent.selectOptions(within(box).getByLabelText('Saved food'), 'Oat bowl')
    expect(within(box).getByLabelText('Calories (kcal)')).toHaveValue('350')
    await userEvent.selectOptions(within(box).getByLabelText('Saved food'), '')
    await submit('Add food', { Food: 'Tea', 'Calories (kcal)': '30', 'Also save to my foods': 'yes' }, 'Save')
    expect(await items('Snacks')).toEqual(['Tea30 kcal'])
    expect(await rows("select eaten_on::text, food_id is not null as linked from public.meals")).toEqual([{ eaten_on: '2026-12-26', linked: true }, { eaten_on: '2026-12-26', linked: true }])

    await visit(router, '/food/foods')
    await userEvent.type(await screen.findByLabelText('Search'), 'oat')
    expect(await items('Saved foods')).toHaveLength(1)
    await press('Edit Oat bowl')
    await submit('Edit food', { 'Calories (kcal)': '400' }, 'Save food')
    expect(await screen.findByText(/400 kcal/)).toBeVisible()
    await press('Delete Oat bowl')
    await submit('Delete food', {}, 'Delete food')
    expect(await screen.findByText('No matching foods')).toBeVisible()
    expect(await rows("select name, calories::int, food_id from public.meals where name = 'Oat bowl'")).toEqual([{ name: 'Oat bowl', calories: 700, food_id: null }])
  })

  it('leaves no food behind when the diary entry fails, and keeps what was typed', async () => {
    await openApp(server, '/food', AMINA)
    await press('Add food')
    const box = await dialog('Add food')
    await userEvent.type(within(box).getByLabelText('Food'), 'Soup')
    // A new food needs the server; a diary entry alone could wait on the device.
    await userEvent.click(within(box).getByLabelText('Also save to my foods'))
    server.auth.state.offline = true
    await press('Save', box)
    expect(await within(box).findByRole('alert')).toHaveTextContent('could not reach the server')
    server.auth.state.offline = false
    expect(within(box).getByLabelText('Food')).toHaveValue('Soup')
    await rows("alter table public.meals add constraint broken check (name <> 'Soup')")
    await press('Save', box)
    await waitFor(() => expect(within(box).getByRole('alert')).toHaveTextContent('One of the values is not allowed'))
    expect(await rows('select 1 from public.foods')).toEqual([])
    await rows('alter table public.meals drop constraint broken')
    await submit('Add food', {}, 'Save')
    expect(await items('Lunch')).toEqual(['Soup13:00 · No nutrition values'])
    expect(await screen.findByText('1 entry has no calories, so the total may be too low.')).toBeVisible()
  })
})

describe('planning', () => {
  it('plans meals, eats one, and compares the day', async () => {
    const { router } = await openApp(server, '/food/planner', AMINA)
    await press(/^Plan a meal for Sunday.* 27 Dec$/)
    await submit('Plan a meal', { Food: 'Rice', 'Calories (kcal)': '200', Meal: 'Lunch' }, 'Save')
    await press(/^Plan a meal for Tuesday.* 29 Dec$/)
    await submit('Plan a meal', { Food: 'Soup', 'Calories (kcal)': '150', Meal: 'Dinner' }, 'Save')
    expect(await items(/^Tuesday/)).toEqual(['SoupDinner · 150 kcal'])
    // A later day cannot be eaten yet.
    expect(screen.getAllByRole('button', { name: /^I ate/ })).toHaveLength(1)
    await press('Edit Soup')
    await submit('Edit planned meal', { Quantity: '2' }, 'Save')
    expect(await screen.findByText('Dinner · 2 × serving · 300 kcal')).toBeVisible()

    await visit(router, '/food')
    expect(await screen.findByText('Planned: 200 kcal, 0 of 1 planned meal eaten.')).toBeVisible()
    await press('I ate Rice')
    expect(await screen.findByText('Planned: 200 kcal, 1 of 1 planned meal eaten.')).toBeVisible()
    expect(await items('Lunch')).toEqual(['Rice200 kcal'])
    await visit(router, '/food/planner')
    expect(await screen.findByText('Eaten')).toBeVisible()
    await press('Delete Rice')
    await submit('Delete planned meal', {}, 'Delete planned meal')
    await waitFor(async () => expect(await rows('select name from public.planned_meals')).toEqual([{ name: 'Soup' }]))
    expect(await rows('select name, planned_id from public.meals')).toEqual([{ name: 'Rice', planned_id: null }])
    await press('Day')
    expect(await screen.findByText('Nothing planned.')).toBeVisible()
    expect(screen.getAllByRole('heading', { level: 2, name: /27 Dec/ })).toHaveLength(2)
  })

  it('saves a week as a meal plan, changes it, and uses it for other dates', async () => {
    await add('planned_meals', { ...rice, planned_on: TODAY, meal_type: 'lunch' })
    await add('planned_meals', { ...rice, name: 'Soup', planned_on: '2026-12-29', meal_type: 'dinner', estimated: true })
    const { router } = await openApp(server, '/food/planner', AMINA)
    await press('Save as meal plan')
    await submit('Save as meal plan', { Name: 'Simple week', Notes: 'Cheap' }, 'Save meal plan')
    expect(await items('Day 1')).toEqual(['RiceLunch · 1 cup · 200 kcal · Protein 4 g'])
    expect(await items('Day 3')).toEqual(['Soup EstimateDinner · 1 cup · 200 kcal · Protein 4 g'])
    await press('Add a meal to day 2')
    await submit('Add a meal', { Food: 'Egg', Meal: 'Breakfast' }, 'Save')
    expect(await items('Day 2')).toEqual(['EggBreakfast · No nutrition values'])
    await press('Edit Egg')
    await submit('Edit meal', { Day: 'Day 7' }, 'Save')
    await waitFor(async () => expect(await items('Day 7')).toHaveLength(1))
    await press('Delete Soup')
    await submit('Delete meal', {}, 'Delete meal')
    await waitFor(async () => expect(await items('Day 3')).toEqual([]))
    await press('Use this plan')
    setDate(await dialog('Use this plan'), 'Day 1 is on', '2027-01-03')
    await submit('Use this plan', {}, 'Add to planner')
    expect(await screen.findByText('2 meals added to the planner from 3 Jan 2027.')).toBeVisible()
    expect(await rows("select planned_on::text, name, calories::int from public.planned_meals where planned_on > '2027-01-01' order by 1")).toEqual([{ planned_on: '2027-01-03', name: 'Rice', calories: 200 }, { planned_on: '2027-01-09', name: 'Egg', calories: null }])
    await press('Delete')
    await submit('Delete meal plan', {}, 'Delete meal plan')
    expect(await screen.findByText('No meal plans yet')).toBeVisible()
    expect(await rows('select count(*)::int as n from public.planned_meals')).toEqual([{ n: 4 }])
    await press('New meal plan')
    await submit('New meal plan', { Name: 'By hand' }, 'Save meal plan')
    expect(await screen.findByRole('heading', { name: 'By hand' })).toBeVisible()
    await visit(router, '/food/plans')
    expect(await screen.findByText('No meals yet')).toBeVisible()
  })
})

describe('water, goals and reports', () => {
  it('tracks water with your own sizes', async () => {
    await openApp(server, '/food/water', AMINA)
    await press('Add 250 ml of water')
    expect(await items('Entries')).toEqual(['250 ml13:00'])
    await press('Change sizes')
    const box = await dialog('Serving sizes')
    await userEvent.clear(within(box).getByLabelText('Sizes in ml'))
    await press('Save sizes', box)
    expect(within(box).getByText(/^Enter 1 to 6 whole amounts/)).toBeVisible()
    await submit('Serving sizes', { 'Sizes in ml': '750, 330' }, 'Save sizes')
    await press('Add 750 ml of water')
    await waitFor(async () => expect(await items('Entries')).toHaveLength(2))
    expect(screen.queryByRole('button', { name: 'Add 250 ml of water' })).not.toBeInTheDocument()
    expect(within(await card('Water this day')).getByText('1 L')).toBeVisible()
    await press('Edit 750 ml')
    await submit('Edit water', { 'Amount (ml)': '800' }, 'Save water')
    await press('Delete 250 ml')
    await submit('Delete water', {}, 'Delete water')
    await waitFor(async () => expect(await rows('select amount_ml from public.water_logs')).toEqual([{ amount_ml: 800 }]))
    await press('Other amount')
    setDate(await dialog('Add water'), 'Date', '2026-12-25')
    await submit('Add water', { 'Amount (ml)': '1200', Time: '' }, 'Save water')
    expect(await screen.findByText('Average on recorded days: 1 L')).toBeVisible()
    expect(await rows(`select water_sizes_ml from public.profiles where user_id in ('${amina}', '${rafi}') order by water_sizes_ml`)).toEqual([{ water_sizes_ml: [250, 500] }, { water_sizes_ml: [330, 750] }])
  })

  it('follows daily targets that you set yourself', async () => {
    await add('meals', { ...rice, eaten_on: TODAY, meal_type: 'lunch', calories: 2100 })
    await add('meals', { ...rice, eaten_on: '2026-12-25', meal_type: 'lunch', calories: 1000 })
    const { router } = await openApp(server, '/food/goals', AMINA)
    const form = within(await card('Daily targets'))
    for (const label of ['Calories (kcal)', 'Water (ml)']) expect(form.getByLabelText(label)).toHaveValue('')
    await userEvent.type(form.getByLabelText('Calories (kcal)'), '20.5')
    await press('Save targets')
    expect(form.getByText('Enter a whole number up to 20,000.')).toBeVisible()
    await userEvent.clear(form.getByLabelText('Calories (kcal)'))
    await userEvent.type(form.getByLabelText('Calories (kcal)'), '2000')
    await userEvent.type(form.getByLabelText('Water (ml)'), '2500')
    await press('Save targets')
    expect(await screen.findByText('Targets saved.')).toBeVisible()
    expect(await screen.findByText('2,100 kcal of 2,000 kcal, 100 kcal above')).toBeVisible()
    expect(screen.getByText('Average 1,000 kcal. At or above the target on 0 of 1 recorded day.')).toBeVisible()
    expect(await rows('select metric, target::int, period from public.goals order by metric')).toEqual([{ metric: 'calories', target: 2000, period: 'daily' }, { metric: 'water_ml', target: 2500, period: 'daily' }])
    await userEvent.clear(form.getByLabelText('Calories (kcal)'))
    await press('Save targets')
    await waitFor(async () => expect(await rows('select metric from public.goals')).toEqual([{ metric: 'water_ml' }]))
    await visit(router, '/food')
    expect(await screen.findByText('0 ml of 2.5 L, 2.5 L left')).toBeVisible()
    await press('Add 500 ml of water')
    expect(await screen.findByText('500 ml of 2.5 L, 2 L left')).toBeVisible()
  })

  it('searches the history and exports it', async () => {
    await add('meals', { ...rice, eaten_on: TODAY, eaten_at: '13:00', meal_type: 'lunch' })
    await add('meals', { ...rice, name: '=Soup', eaten_on: '2026-12-20', meal_type: 'dinner', estimated: true, quantity: 2 })
    await add('meals', { ...rice, name: 'Long ago', eaten_on: '2026-01-05', meal_type: 'dinner' })
    const saved = catchDownloads()
    await openApp(server, '/food/history', AMINA)
    expect(await items('Diary entries')).toEqual(['Rice27 Dec 2026 · Lunch · 13:00 · 1 cup · 200 kcal · Protein 4 g', '=Soup Estimate20 Dec 2026 · Dinner · 2 × 1 cup · 200 kcal · Protein 4 g'])
    await userEvent.selectOptions(screen.getByLabelText('Meal'), 'Dinner')
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '' } })
    await waitFor(async () => expect(await items('Diary entries')).toHaveLength(2))
    await userEvent.type(screen.getByLabelText('Search'), 'soup')
    await press('Export CSV')
    expect((await saved[0]?.text())?.split('\r\n').slice(1)).toEqual([`"2026-12-20","","Dinner","'=Soup","1 cup","2","200","4","","","","Yes",""`])
    await userEvent.type(screen.getByLabelText('Search'), 'xyz')
    expect(screen.getByText('No matching entries')).toBeVisible()
  })

  it('reports averages, plans, meals and foods from what was recorded', async () => {
    const planned = await add('planned_meals', { ...rice, planned_on: TODAY, meal_type: 'lunch', calories: 300 })
    await add('planned_meals', { ...rice, planned_on: '2026-12-29', meal_type: 'lunch' })
    await add('meals', { ...rice, eaten_on: TODAY, meal_type: 'lunch', calories: 300, planned_id: planned })
    await add('meals', { ...rice, name: 'Tea', eaten_on: TODAY, meal_type: 'snack', calories: 100, protein_g: null })
    await add('meals', { ...rice, eaten_on: '2026-12-10', meal_type: 'lunch', calories: 800 })
    await add('meals', { name: 'Unknown', eaten_on: '2026-12-10', meal_type: 'lunch', estimated: true })
    await add('water_logs', { drunk_on: '2026-12-11', amount_ml: 1500 })
    const saved = catchDownloads()
    await openApp(server, '/food/reports', AMINA)
    expect(await figure('Daily averages', 'Calories')).toBe('400 kcal')
    expect(await figure('Planned and eaten', 'Planned meals')).toBe('1')
    expect(await figure('Planned and eaten', 'Calories planned')).toBe('300 kcal')
    expect(await figure('Planned and eaten', 'Calories eaten')).toBe('400 kcal')
    await press('Month')
    await waitFor(async () => expect(await figure('Daily averages', 'Calories')).toBe('600 kcal'))
    expect(await figure('Daily averages', 'Water')).toBe('1.5 L')
    expect(await figure('Daily averages', 'Fat')).toBe('Not recorded')
    expect(screen.getByText('2 days with food')).toBeVisible()
    expect(screen.getByText('1 entry has no calories, so the figures may be too low.')).toBeVisible()
    expect(within(await card('Calories by meal')).getByRole('meter', { name: 'Lunch' })).toHaveAttribute('aria-valuenow', '92')
    expect(await items('Eaten most often')).toEqual(['Rice1,100 kcal', 'Tea100 kcal', 'UnknownNot recorded'])
    await userEvent.selectOptions(screen.getByLabelText('Value'), 'Water')
    expect(screen.getByRole('row', { name: '11 Dec 2026 1.5 L' })).toBeInTheDocument()
    await press('Export CSV')
    expect((await saved[0]?.text())?.split('\r\n').slice(1)).toEqual(['"2026-12-10","2","800","4","","","","","1","1"', '"2026-12-11","0","","","","","","1500","0","0"', '"2026-12-27","2","400","4","","","","","0","0"'])
    await press('Year')
    await userEvent.selectOptions(await screen.findByLabelText('Value'), 'Calories')
    expect(await screen.findByRole('row', { name: 'December 600 kcal' })).toBeInTheDocument()
  })
})

describe('privacy, failures and the classic app', () => {
  it('shows nothing of one person to another', async () => {
    await add('foods', { name: 'Private food', favorite: true })
    await add('meals', { name: 'Private entry', eaten_on: TODAY, meal_type: 'lunch', calories: 9 })
    await add('planned_meals', { name: 'Private meal', planned_on: TODAY, meal_type: 'lunch' })
    await add('water_logs', { drunk_on: TODAY, amount_ml: 777 })
    const plan = await add('meal_plans', { name: 'Private plan' })
    const { router } = await openApp(server, `/food/plans/${plan}`, RAFI)
    expect(await screen.findByText('Meal plan not found')).toBeVisible()
    for (const [path, text] of [
      ['/food', 'Set daily targets'], ['/food/plans', 'No meal plans yet'], ['/food/foods', 'No saved foods yet'], ['/food/water', 'No water recorded.'], ['/food/goals', 'Enter a target to follow it here.'],
      ['/food/history', 'No entries in this period'], ['/food/reports', '0 days with food'],
    ] as const) {
      await visit(router, path)
      expect(await screen.findByText(text)).toBeVisible()
      expect(document.body).not.toHaveTextContent(/private|777/i)
    }
    await visit(router, '/food/planner')
    expect(await screen.findAllByText('Nothing planned.')).toHaveLength(7)
  })

  it('shows an error with a way to retry', async () => {
    const { router } = await openApp(server, '/settings', AMINA)
    server.auth.state.offline = true
    await visit(router, '/food')
    expect(await screen.findByRole('alert', undefined, { timeout: 15_000 })).toHaveTextContent('could not reach the server')
    server.auth.state.offline = false
    await press('Try again')
    expect(await screen.findByRole('heading', { name: 'Daily total' })).toBeVisible()
  })

  it('keeps classic meals viewable, and asks visitors to sign in for the rest', async () => {
    localStorage.setItem('lifeos-data-v1', JSON.stringify({ entries: [{ date: '2026-12-20', meals: [{ id: 'm', foodNotes: 'Classic lunch', calories: 500 }] }] }))
    const first = await openApp(server, '/food')
    expect(await screen.findByText(/Classic lunch/)).toBeVisible()
    first.unmount()
    const second = await openApp(server, '/food', AMINA)
    await userEvent.click(await screen.findByRole('link', { name: 'View them' }))
    expect(await screen.findByText(/Classic lunch/)).toBeVisible()
    second.unmount()
    await closeApps()
    const { router } = await openApp(server, '/food/planner')
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
  })
})
