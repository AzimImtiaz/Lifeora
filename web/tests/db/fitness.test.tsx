import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { card, closeApps, dialog, openApp, press, submit, PASSWORD } from './app'
import { ALICE, createDatabase } from './database'
import { createTestServer, type TestServer } from './server'

const AMINA = 'amina@example.test'
const RAFI = 'rafi@example.test'
const TODAY = '2026-12-27'
const RETRIES = { timeout: 15_000 }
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
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 27, 9) })
  await server.database.db.exec('delete from public.workouts; delete from public.workout_plans; delete from public.goals; delete from public.exercises; delete from public.body_measurements; delete from public.progress_photos; delete from storage.objects')
  server.files.clear()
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
const type = async (label: string, value: string) => {
  const field = await screen.findByLabelText(label)
  await userEvent.clear(field)
  if (value) await userEvent.type(field, value)
}
const figures = async (name: string) => within(await card(name)).getAllByRole('definition').map((item) => item.textContent)
const catchDownloads = () => {
  const saved: Blob[] = []
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: (blob: Blob) => (saved.push(blob), 'blob:x'), revokeObjectURL: () => undefined }))
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
  return saved
}
/** A finished workout with sets of [weight, repetitions]. */
async function train(performed_on: string, exercise_id: string, sets: [number, number][], minutes: number | null = 60, name = 'Push') {
  const workout_id = await add('workouts', { name, performed_on, minutes })
  for (const [position, [weight_kg, reps]] of sets.entries()) await add('workout_sets', { workout_id, exercise_id, position, weight_kg, reps })
  return workout_id
}

describe('rules in the database', () => {
  it('keeps everything that was saved before the fitness migration', async () => {
    const id = (n: number) => `00000000-0000-4000-9000-00000000000${n}`
    const { db } = await createDatabase({
      '20261227140000_fitness_details.sql': `
        insert into public.exercises (id, user_id, name) values ('${id(1)}', '${ALICE}', 'Old press');
        insert into public.workout_plans (id, user_id, name, weekdays) values ('${id(2)}', '${ALICE}', 'Old plan', '{1}');
        insert into public.workout_plan_exercises (user_id, plan_id, exercise_id, sets, reps) values ('${ALICE}', '${id(2)}', '${id(1)}', 3, 8);
        insert into public.workouts (id, user_id, plan_id, name, performed_on) values ('${id(3)}', '${ALICE}', '${id(2)}', 'Old workout', '2026-01-05');
        insert into public.workout_sets (user_id, workout_id, exercise_id, reps, weight_kg) values ('${ALICE}', '${id(3)}', '${id(1)}', 8, 30);
        insert into public.body_measurements (user_id, measured_on, weight_kg) values ('${ALICE}', '2026-01-05', 70);
        insert into public.goals (user_id, title, module, target) values ('${ALICE}', 'Old goal', 'fitness', 5);`,
    })
    const one = async (sql: string) => (await db.query(sql)).rows
    expect(await one('select name, kind, notes from public.exercises')).toEqual([{ name: 'Old press', kind: 'weight', notes: '' }])
    expect(await one('select sets, reps, rest_seconds from public.workout_plan_exercises')).toEqual([{ sets: 3, reps: 8, rest_seconds: null }])
    expect(await one('select sets::int, top_weight_kg::int, top_weight_reps, volume_kg::int from public.exercise_history')).toEqual([{ sets: 1, top_weight_kg: 30, top_weight_reps: 8, volume_kg: 240 }])
    expect(await one('select weight_kg::int, waist_cm from public.body_measurements')).toEqual([{ weight_kg: 70, waist_cm: null }])
    expect(await one('select title, exercise_id from public.goals')).toEqual([{ title: 'Old goal', exercise_id: null }])
    await db.close()
  })

  it("saves a workout and a plan whole or not at all, and never into another person's account", async () => {
    const exercise = await add('exercises', { name: 'Squat' })
    const workout = await train(TODAY, exercise, [[50, 5]])
    const plan = await add('workout_plans', { name: 'Legs' })
    const call = (user: string | null, name: string, argument: object) => server.database.as(user, (tx) => tx.query(`select public.${name}($1)`, [JSON.stringify(argument)]))
    const input = { id: workout, name: 'Changed', performed_on: TODAY }
    await expect(call(amina, 'save_workout', { ...input, sets: [{ exercise_id: exercise, reps: 5 }, { exercise_id: exercise, reps: -1 }] })).rejects.toThrow(/check constraint/)
    expect(await rows('select name, reps from public.workouts w join public.workout_sets s on s.workout_id = w.id')).toEqual([{ name: 'Push', reps: 5 }])
    await expect(call(rafi, 'save_workout', { ...input, sets: [] })).rejects.toThrow(/no longer exists/)
    await expect(call(rafi, 'save_workout', { name: 'Mine', performed_on: TODAY, sets: [{ exercise_id: exercise, reps: 5 }] })).rejects.toThrow(/foreign key/)
    await expect(call(rafi, 'save_workout_plan', { id: plan, name: 'Mine', exercises: [] })).rejects.toThrow(/no longer exists/)
    await expect(call(rafi, 'save_workout_plan', { name: 'Mine', exercises: [{ exercise_id: exercise }] })).rejects.toThrow(/foreign key/)
    for (const name of ['save_workout', 'save_workout_plan']) await expect(call(null, name, {})).rejects.toThrow(/permission denied/)
    expect(await rows(`select 1 from public.workouts where user_id = '${rafi}' union all select 1 from public.workout_plans where user_id = '${rafi}'`)).toEqual([])
  })

  it('refuses impossible measurements', async () => {
    await expect(add('body_measurements', { measured_on: TODAY })).rejects.toThrow(/not_empty/)
    await expect(add('body_measurements', { measured_on: TODAY, waist_cm: 0 })).rejects.toThrow(/check constraint/)
    await add('body_measurements', { measured_on: TODAY, waist_cm: 80 })
    await expect(add('body_measurements', { measured_on: TODAY, waist_cm: 81 })).rejects.toThrow(/duplicate key/)
  })
})

describe('exercises and plans', () => {
  it('adds, edits, archives and deletes exercises', async () => {
    await openApp(server, '/fitness/exercises', AMINA)
    expect(await screen.findByText('Your library is empty')).toBeVisible()
    await press('Add 20 common exercises')
    expect(await screen.findByRole('link', { name: 'Bench press' })).toBeVisible()
    expect(screen.queryByRole('button', { name: /common exercise/ })).not.toBeInTheDocument()
    await press('Add exercise')
    const box = await dialog('Add exercise')
    await userEvent.type(within(box).getByLabelText('Name'), 'Bench press')
    await press('Save exercise', box)
    expect(await within(box).findByRole('alert')).toHaveTextContent('You already have an exercise with this name.')
    await submit('Add exercise', { Name: 'Dead hang', 'Muscle group': 'Grip', 'What you record': 'Time', Notes: 'Full grip' }, 'Save exercise')
    await userEvent.selectOptions(screen.getByLabelText('Muscle group'), 'Grip')
    await userEvent.click(await screen.findByRole('link', { name: 'Dead hang' }))
    await press('Edit')
    await submit('Edit exercise', { Name: 'Bar hang' }, 'Save exercise')
    expect(await screen.findByRole('heading', { name: 'Bar hang' })).toBeVisible()
    await press('Archive')
    expect(await screen.findByText('Archived')).toBeVisible()
    await press('Delete')
    await submit('Delete exercise', {}, 'Delete exercise')
    expect(await screen.findByText('20 exercises')).toBeVisible()
    expect(await rows("select 1 from public.exercises where name = 'Bar hang'")).toEqual([])
  })

  it('makes a plan from a routine, changes it, and shows it in the schedule', async () => {
    await add('exercises', { name: 'bench PRESS' })
    const { router } = await openApp(server, '/fitness/plans', AMINA)
    await userEvent.click(await screen.findByRole('link', { name: 'Push' }))
    await type('bench PRESS, sets', '3')
    await type('bench PRESS, repetitions', '0')
    await press('Sunday')
    await press('Wednesday')
    await press('Save plan')
    expect(await screen.findByRole('alert')).toHaveTextContent('bench PRESS: enter the repetitions')
    await type('bench PRESS, repetitions', '8')
    await type('bench PRESS, weight in kg', '42.5')
    await type('bench PRESS, rest in seconds', '90')
    await press('Remove Lateral raise')
    await press('Move Overhead press up')
    await press('Save plan')
    const plan = await card('Push')
    expect(within(plan).getByText('Sunday, Wednesday')).toBeVisible()
    expect(within(plan).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Overhead press', 'bench PRESS: 3 sets of 42.5 kg × 8', 'Incline dumbbell press', 'Triceps pushdown'])
    // The existing exercise was used, whatever its capital letters.
    expect(await rows('select count(*)::int as n from public.exercises')).toEqual([{ n: 4 }])
    await userEvent.click(screen.getByRole('link', { name: 'Edit Push' }))
    await type('Name', 'Push day')
    await press('Save plan')
    await card('Push day')
    await router.navigate('/fitness')
    expect(await screen.findByRole('link', { name: 'Start Push day' })).toBeVisible()
    expect(within(await card('Weekly schedule')).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Sun 27Push day', 'Mon 28Rest', 'Tue 29Rest', 'Wed 30Push day', 'Thu 31Rest', 'Fri 1Rest', 'Sat 2Rest'])
    await router.navigate('/fitness/plans')
    await press('Archive Push day')
    expect(await screen.findByText('No plans yet')).toBeVisible()
    await userEvent.selectOptions(screen.getByLabelText('Show'), 'Archived')
    await press('Delete Push day')
    await submit('Delete plan', {}, 'Delete plan')
    expect(await rows('select 1 from public.workout_plans')).toEqual([])
  })
})

describe('workouts', () => {
  it('logs a planned workout with a timer and rest, survives a reload, then edits, repeats and deletes it', async () => {
    const bench = await add('exercises', { name: 'Bench press' })
    await train('2026-12-20', bench, [[40, 8]])
    const plan = await add('workout_plans', { name: 'Push', weekdays: '{0}' })
    await add('workout_plan_exercises', { plan_id: plan, exercise_id: bench, sets: 2, reps: 8, rest_seconds: 90 })
    const first = await openApp(server, `/fitness/log?plan=${plan}`, AMINA)
    expect(await screen.findByText('Last time, 20 Dec 2026: 1 set, best 40 kg × 8')).toBeVisible()
    expect(screen.getByLabelText('Bench press, set 1, weight in kg')).toHaveValue('40')
    await type('Bench press, set 1, weight in kg', '45')
    await press('Done: Bench press, set 1')
    expect(await screen.findByText('Rest 1:30')).toBeVisible()
    await press('Add 30 s')
    expect(screen.getByText('Rest 2:00')).toBeVisible()
    vi.setSystemTime(new Date(2026, 11, 27, 9, 2))
    expect(await screen.findByText('Rest is over', undefined, { timeout: 3000 })).toBeVisible()
    await press('Close', screen.getByText('Rest is over').parentElement ?? undefined)
    expect(screen.getByText('1 set not marked as done. Only finished sets are saved.')).toBeVisible()

    // Closing the page keeps the unfinished workout in this browser.
    first.unmount()
    const { router } = await openApp(server, '/fitness', AMINA)
    await userEvent.click(await screen.findByRole('link', { name: 'Continue' }))
    expect(await screen.findByLabelText('Bench press, set 1, weight in kg')).toHaveValue('45')
    vi.setSystemTime(new Date(2026, 11, 27, 9, 50))
    await press('Save workout')
    expect(await screen.findByText('Personal record: 45 kg')).toBeVisible()
    const saved = await card('Bench press')
    expect(within(saved).getByText('45 kg × 8')).toBeVisible()
    expect(await rows(`select minutes, plan_id from public.workouts where performed_on = '${TODAY}'`)).toEqual([{ minutes: 50, plan_id: plan }])
    expect(await rows(`select rest_seconds from public.workout_sets where weight_kg = 45`)).toEqual([{ rest_seconds: 90 }])

    await userEvent.click(screen.getByRole('link', { name: 'Edit' }))
    await press('Add set to Bench press')
    await type('Bench press, set 2, repetitions', '6')
    await type('Notes', 'Felt strong')
    await press('Save workout')
    await screen.findByRole('link', { name: 'Do it again' })
    expect(screen.getByText('Felt strong')).toBeVisible()
    await screen.findByText('45 kg × 6')
    expect(within(await card('Bench press')).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['45 kg × 8', '45 kg × 6'])

    await userEvent.click(screen.getByRole('link', { name: 'Do it again' }))
    expect(await screen.findByLabelText('Bench press, set 2, repetitions')).toHaveValue('6')
    // Adding an exercise in between keeps what was typed.
    await type('Notes', 'Again')
    await press('New exercise')
    await submit('New exercise', { Name: 'Dip', 'What you record': 'Repetitions' }, 'Save exercise')
    await type('Dip, set 1, repetitions', '12')
    expect(screen.getByLabelText('Notes')).toHaveValue('Again')
    await press('Mark all as done')
    await type('Duration in minutes', '30')
    await press('Save workout')
    expect(await screen.findByText('12 reps')).toBeVisible()
    expect(await rows('select count(*)::int as n from public.workouts')).toEqual([{ n: 3 }])
    await press('Delete')
    await submit('Delete workout', {}, 'Delete workout')
    expect(await screen.findByText('2 workouts')).toBeVisible()
    await router.navigate(`/fitness/exercises/${bench}`)
    expect(await screen.findByText('45 kg × 8 / 45 kg × 6')).toBeVisible()
    // An exercise with recorded sets can be archived, not deleted, and keeps its type.
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument()
    await press('Edit')
    expect(within(await dialog('Edit exercise')).getByLabelText('What you record')).toBeDisabled()
  })

  it('checks a workout before saving, and discards one', async () => {
    await add('exercises', { name: 'Running', kind: 'distance' })
    await openApp(server, '/fitness/log', AMINA)
    await press('Save workout')
    expect(await screen.findByRole('alert')).toHaveTextContent('Enter a name for the workout.')
    await type('Name', 'Morning run')
    await userEvent.selectOptions(screen.getByLabelText('Exercise'), 'Running')
    await press('Done: Running, set 1')
    await press('Save workout')
    expect(screen.getByRole('alert')).toHaveTextContent('Running, set 1: enter a distance or the minutes.')
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-12-28' } })
    expect(screen.getByRole('button', { name: 'Save workout' })).toBeDisabled()
    await press('Discard')
    await submit('Discard workout', {}, 'Discard workout')
    expect(screen.getByLabelText('Name')).toHaveValue('')
    await type('Name', 'Evening run')
    await userEvent.selectOptions(screen.getByLabelText('Exercise'), 'Running')
    await type('Running, set 1, distance in km', '5.2')
    await type('Running, set 1, minutes', '28.5')
    await press('Done: Running, set 1')
    await press('Save workout')
    expect(await screen.findByText('5.2 km, 28:30 min')).toBeVisible()
    expect(await rows('select distance_m::int, seconds from public.workout_sets')).toEqual([{ distance_m: 5200, seconds: 1710 }])
  })

  it('searches, filters and exports the history', async () => {
    const bench = await add('exercises', { name: 'Bench press' })
    const squat = await add('exercises', { name: 'Squat' })
    await train('2026-12-20', bench, [[40, 8], [40, 6]])
    await train('2026-12-22', squat, [[60, 5]], null, 'Legs')
    const saved = catchDownloads()
    await openApp(server, '/fitness/workouts', AMINA)
    const list = async (name: string) => within(await card(name)).getAllByRole('listitem').map((item) => item.textContent)
    expect(await list('All workouts')).toEqual(['Legs1 exercise, 1 set · 300 kg lifted22 Dec 2026', 'Push1 h · 1 exercise, 2 sets · 560 kg lifted20 Dec 2026'])
    await userEvent.type(screen.getByLabelText('Search'), 'squat')
    expect(await list('Matching workouts')).toHaveLength(1)
    await press('Clear filters')
    await userEvent.selectOptions(screen.getByLabelText('Exercise'), 'Bench press')
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-12-21' } })
    await press('Export CSV')
    await waitFor(() => expect(saved).toHaveLength(1))
    expect((await saved[0]?.text())?.split('\r\n').slice(1)).toEqual(['"2026-12-20","Push","60","Bench press","1","40","8","","","",""', '"2026-12-20","Push","60","Bench press","2","40","6","","","",""'])
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-12-21' } })
    expect(screen.getByText('No matching workouts')).toBeVisible()
  })
})

describe('body, goals and reports', () => {
  it('records measurements, one entry a day', async () => {
    const saved = catchDownloads()
    await openApp(server, '/fitness/body', AMINA)
    await press('Add measurements')
    const box = await dialog('Add measurements')
    await press('Save measurements', box)
    expect(within(box).getByText('Enter at least one measurement.')).toBeVisible()
    await userEvent.type(within(box).getByLabelText('Waist (cm)'), '80.55')
    await press('Save measurements', box)
    expect(within(box).getByText('Enter a number up to 500, with at most 1 decimal.')).toBeVisible()
    await submit('Add measurements', { 'Weight (kg)': '72.4', 'Height (cm)': '175', 'Waist (cm)': '80.5', Notes: 'Morning' }, 'Save measurements')
    expect(await screen.findByText('Weight 72.4 kg, Height 175 cm, Waist 80.5 cm')).toBeVisible()
    await press('Add measurements')
    const again = await dialog('Add measurements')
    await userEvent.type(within(again).getByLabelText('Weight (kg)'), '71')
    await press('Save measurements', again)
    expect(await within(again).findByRole('alert')).toHaveTextContent('You already have measurements for this day.')
    fireEvent.change(within(again).getByLabelText('Date'), { target: { value: '2026-12-20' } })
    await press('Save measurements', again)
    expect(await screen.findByText('Up 1.4 kg since 20 Dec 2026')).toBeVisible()
    expect(await figures('Latest')).toEqual(['72.4 kg', '175 cm', '80.5 cm'])
    await press('Edit measurements of 20 Dec 2026')
    await submit('Edit measurements', { 'Weight (kg)': '73' }, 'Save measurements')
    expect(await screen.findByText('Down 0.6 kg since 20 Dec 2026')).toBeVisible()
    await press('Export CSV')
    expect((await saved[0]?.text())?.split('\r\n')[1]).toBe('"2026-12-27","72.4","","175","","","","","80.5","","","","Morning"')
    await press('Delete measurements of 20 Dec 2026')
    await submit('Delete measurements', {}, 'Delete measurements')
    await waitFor(async () => expect(await rows('select weight_kg::float as weight from public.body_measurements')).toEqual([{ weight: 72.4 }]))
  })

  it('keeps photos private, smaller and without hidden details', async () => {
    const drawn: number[][] = []
    vi.stubGlobal('createImageBitmap', (file: File) => (file.name.endsWith('.txt') ? Promise.reject(new Error('Not a picture')) : Promise.resolve({ width: 3200, height: 2400, close: () => undefined })))
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: (_: unknown, ...box: number[]) => drawn.push(box) } as never)
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) => done(new Blob(['redrawn'], { type: 'image/jpeg' })))
    await openApp(server, '/fitness/body', AMINA)
    await press('Add photo')
    const box = await dialog('Add photo')
    await press('Save photo', box)
    expect(within(box).getByText('Choose a photo.')).toBeVisible()
    fireEvent.change(within(box).getByLabelText('Photo'), { target: { files: [new File(['x'], 'notes.txt')] } })
    await press('Save photo', box)
    expect(await within(box).findByRole('alert')).toHaveTextContent('notes.txt could not be opened as a photo.')
    fireEvent.change(within(box).getByLabelText('Photo'), { target: { files: [new File(['original with location'], 'me.jpg')] } })
    await submit('Add photo', { View: 'Side' }, 'Save photo')
    const picture = await screen.findByAltText('Progress photo: Side, 27 Dec 2026')
    expect(picture).toHaveAttribute('src', `data:image/jpeg;base64,${btoa('redrawn')}`)
    expect(drawn).toEqual([[0, 0, 1600, 1200]])
    const [stored] = await rows('select name from storage.objects')
    expect(stored?.name).toMatch(new RegExp(`^${amina}/photos/[0-9a-f-]{36}$`))
    await press('Edit photo: Side, 27 Dec 2026')
    await submit('Edit photo', { View: 'Back', Notes: 'Week 1' }, 'Save photo')
    await press('Open photo: Back, 27 Dec 2026')
    expect(within(await dialog('Back, 27 Dec 2026')).getByText('Week 1')).toBeVisible()
    await press('Close')

    // Another person cannot open the file or see that it exists.
    await closeApps()
    document.body.innerHTML = ''
    const { client } = await openApp(server, '/fitness/body', RAFI)
    expect(await screen.findByText('No photos yet.')).toBeVisible()
    const files = client.storage.from('attachments')
    expect((await files.download(String(stored?.name))).error).toBeTruthy()
    await files.remove([String(stored?.name)])
    expect(server.files.size).toBe(1)
  })

  it('deletes a photo together with its file', async () => {
    const path = `${amina}/photos/one`
    await add('progress_photos', { taken_on: TODAY, path })
    await rows(`insert into storage.objects (bucket_id, name) values ('attachments', '${path}')`)
    server.files.set(`attachments/${path}`, { bytes: new ArrayBuffer(1), type: 'image/jpeg' })
    await openApp(server, '/fitness/body', AMINA)
    await press('Delete photo: Front, 27 Dec 2026')
    await submit('Delete photo', {}, 'Delete photo')
    expect(await screen.findByText('No photos yet.')).toBeVisible()
    expect(server.files.size).toBe(0)
  })

  it('follows weight, strength and training goals', async () => {
    const bench = await add('exercises', { name: 'Bench press' })
    await train('2026-12-20', bench, [[40, 8]])
    await add('body_measurements', { measured_on: '2026-12-20', weight_kg: 80 })
    await openApp(server, '/fitness/goals', AMINA)
    await press('Add goal')
    await submit('Add goal', { 'Target (kg)': '75', 'Target date': '' }, 'Save goal')
    expect(within(await card('Reach 75 kg')).getByText('Now 80 kg, goal 75 kg')).toBeVisible()
    await press('Add goal')
    await submit('Add goal', { Goal: 'Improve an exercise', Exercise: 'Bench press', 'Target (kg)': '50' }, 'Save goal')
    expect(within(await card('Bench press: 50 kg')).getByText('0%')).toBeVisible()
    await press('Add goal')
    await submit('Add goal', { Goal: 'Train regularly', 'Target (workouts a week)': '3', Title: 'Stay active' }, 'Save goal')
    expect(within(await card('Stay active')).getByText('0 of 3 workouts this week')).toBeVisible()
    expect(await rows('select metric, target::int, start_value::int, period, exercise_id is not null as linked from public.goals order by metric')).toEqual([
      { metric: 'body_weight', target: 75, start_value: 80, period: 'once', linked: false },
      { metric: 'exercise_best', target: 50, start_value: 40, period: 'once', linked: true },
      { metric: 'weekly_workouts', target: 3, start_value: null, period: 'weekly', linked: false },
    ])
    expect(screen.queryByRole('button', { name: 'Mark as achieved' })).not.toBeInTheDocument()
    await press('Edit goal: Bench press: 50 kg')
    fireEvent.change(within(await dialog('Edit goal')).getByLabelText('Target date'), { target: { value: '2027-01-06' } })
    await submit('Edit goal', { 'Target (kg)': '40' }, 'Save goal')
    expect(await screen.findByText('Improve an exercise · 6 Jan 2027, 10 days left')).toBeVisible()
    await press('Mark as achieved')
    await press('Achieved')
    expect(await card('Bench press: 50 kg')).toBeVisible()
    await press('Delete goal: Bench press: 50 kg')
    await submit('Delete goal', {}, 'Delete goal')
    expect(await screen.findByText('No achieved goals')).toBeVisible()
  })

  it('reports training, strength and records from saved workouts', async () => {
    const bench = await add('exercises', { name: 'Bench press', muscle_group: 'Chest' })
    const plank = await add('exercises', { name: 'Plank', muscle_group: 'Core', kind: 'time' })
    await train('2026-11-10', bench, [[40, 8]], 50)
    await train('2026-12-20', bench, [[45, 8], [47.5, 5]], 60)
    const today = await train(TODAY, bench, [[45, 5]], 40)
    await add('workout_sets', { workout_id: today, exercise_id: plank, position: 5, seconds: 60 })
    // Only planned, so it does not count.
    await add('workouts', { name: 'Skipped', performed_on: TODAY, completed: false, minutes: 99 })
    const saved = catchDownloads()
    await openApp(server, '/fitness/reports', AMINA)
    expect(await figures('Training')).toEqual(['2', '1', '1 h 40 min', '50 min', '822.5 kg', '1'])
    const table = within(await card('Strength progress'))
    expect(table.getByRole('row', { name: 'Bench press 3 47.5 kg 40 kg +7.5 kg' })).toBeVisible()
    expect(table.getByRole('row', { name: 'Plank 1 60 seconds None First result' })).toBeVisible()
    expect(within(await card('Sets by muscle group')).getByRole('meter', { name: 'Chest' })).toHaveAttribute('aria-valuenow', '75')
    expect(within(await card('Workouts per week')).getByRole('row', { name: '20 Dec 2026 1' })).toBeInTheDocument()
    await press('Export CSV')
    expect((await saved[0]?.text())?.split('\r\n')[1]).toBe('"Bench press","Chest","2","3","Heaviest weight","47.5","40","kg"')
    await press('Week')
    expect(await figures('Training')).toEqual(['1', '1', '40 min', '40 min', '225 kg', '0'])
    await press('Next week')
    expect(await screen.findAllByText('No sets were recorded in this week.')).toHaveLength(2)
  })
})

describe('privacy, failures and the classic app', () => {
  it('shows nothing of one person to another', async () => {
    const exercise = await add('exercises', { name: 'Private lift' })
    const workout = await train(TODAY, exercise, [[40, 8]], 60, 'Private workout')
    const plan = await add('workout_plans', { name: 'Private plan' })
    await add('body_measurements', { measured_on: TODAY, weight_kg: 70, notes: 'Private note' })
    await add('goals', { title: 'Private goal', module: 'fitness', metric: 'body_weight', target: 60 })
    const { router } = await openApp(server, `/fitness/workouts/${workout}`, RAFI)
    expect(await screen.findByText('Workout not found')).toBeVisible()
    for (const [path, text] of [
      ['/fitness', 'No workouts yet'], ['/fitness/workouts', 'No workouts yet'], [`/fitness/workouts/${workout}/edit`, 'Workout not found'], ['/fitness/plans', 'No plans yet'], [`/fitness/plans/${plan}`, 'Plan not found'],
      ['/fitness/exercises', 'Your library is empty'], [`/fitness/exercises/${exercise}`, 'Exercise not found'], ['/fitness/body', 'No measurements yet'], ['/fitness/goals', 'No active goals'],
    ] as const) {
      await router.navigate(path)
      expect(await screen.findByText(text)).toBeVisible()
      expect(document.body).not.toHaveTextContent(/private (lift|workout|plan|note|goal)/i)
    }
  })

  it('shows an error with a way to retry, and keeps what was typed', async () => {
    const { router } = await openApp(server, '/settings', AMINA)
    server.auth.state.offline = true
    await router.navigate('/fitness/log')
    expect(await screen.findByRole('alert', undefined, RETRIES)).toHaveTextContent('could not reach the server')
    server.auth.state.offline = false
    await press('Try again')
    await type('Name', 'Walk')
    await type('Duration in minutes', '30')
    server.auth.state.offline = true
    await press('Save workout')
    expect(await screen.findByRole('alert')).toHaveTextContent('could not reach the server')
    expect(screen.getByLabelText('Name')).toHaveValue('Walk')
    server.auth.state.offline = false
    await press('Save workout')
    expect(await screen.findByRole('heading', { name: 'Walk' })).toBeVisible()
  })

  it('keeps classic workouts viewable, and asks visitors to sign in for the rest', async () => {
    localStorage.setItem('lifeos-data-v1', JSON.stringify({ entries: [{ date: '2026-12-20', gymDone: true, workoutType: 'Classic push' }] }))
    const first = await openApp(server, '/fitness')
    expect(await screen.findByText('Classic push')).toBeVisible()
    first.unmount()
    const second = await openApp(server, '/fitness', AMINA)
    await userEvent.click(await screen.findByRole('link', { name: 'View them' }))
    expect(await screen.findByText('Classic push')).toBeVisible()
    second.unmount()
    await closeApps()
    const { router } = await openApp(server, '/fitness/plans')
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
  })
})
