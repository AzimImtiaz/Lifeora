import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { card, closeApps, dialog, openApp, press, submit, PASSWORD } from './app'
import { createTestServer, type TestServer } from './server'

const AMINA = 'amina@example.test'
const RAFI = 'rafi@example.test'
let server: TestServer
let amina: string

beforeAll(async () => {
  server = await createTestServer()
  amina = await server.addUser(AMINA, PASSWORD, 'Amina')
  await server.addUser(RAFI, PASSWORD, 'Rafi')
}, 30_000)
beforeEach(async () => {
  // A Sunday.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 27, 9) })
  await server.database.db.exec('delete from public.students')
})
afterEach(async () => {
  vi.useRealTimers()
  server.auth.state.offline = false
  await closeApps()
})

const rows = async (sql: string) => (await server.database.db.query<Record<string, unknown>>(sql)).rows
const student = (values: Record<string, unknown> = {}) => server.database.insert(amina, 'students', { name: 'Nadia', monthly_fee: 3000, joined_on: '2026-10-01', ...values })
const add = (table: string, values: Record<string, unknown>) => server.database.insert(amina, table, values)

describe('students', () => {
  it('adds, checks, edits, finds, archives, restores and deletes a student', async () => {
    const { router } = await openApp(server, '/tuition/students', AMINA)
    await press('Add student')
    const box = await dialog('Add student')
    await userEvent.type(within(box).getByLabelText('Email'), 'wrong')
    await userEvent.type(within(box).getByLabelText('Monthly fee'), '-5')
    await userEvent.clear(within(box).getByLabelText('Fee due day of the month'))
    await userEvent.type(within(box).getByLabelText('Fee due day of the month'), '31')
    await press('Add student', box)
    expect(within(box).getByText('Enter the student’s name.')).toBeVisible()
    expect(within(box).getByText(/valid email address/)).toBeVisible()
    expect(within(box).getByText(/amount above 0/)).toBeVisible()
    expect(within(box).getByText('Enter a day from 1 to 28.')).toBeVisible()
    expect(await rows('select 1 from public.students')).toEqual([])

    await submit(
      'Add student',
      {
        Name: 'Nadia Rahman',
        'Subject or class': 'Physics',
        Phone: '01700 000000',
        Email: 'nadia@example.test',
        'Guardian name': 'Mr Rahman',
        'Guardian phone': '01800 000000',
        Address: 'Dhanmondi',
        'Monthly fee': '3500.50',
        'Fee due day of the month': '5',
        'Joined on': '2026-11-01',
        Notes: 'HSC 2027',
      },
      'Add student',
    )
    const profile = await card('Profile')
    for (const text of ['Physics', '01700 000000', 'nadia@example.test', 'Mr Rahman, 01800 000000', 'Dhanmondi', '৳3,500.5, due on day 5']) expect(within(profile).getByText(text)).toBeVisible()
    expect(screen.getByRole('textbox', { name: 'Notes' })).toHaveValue('HSC 2027')
    expect(await rows('select user_id, name, currency from public.students')).toEqual([{ user_id: amina, name: 'Nadia Rahman', currency: 'BDT' }])

    await press('Edit')
    await submit('Edit student', { Name: 'Nadia R', Phone: '' }, 'Save student')
    expect(await screen.findByRole('heading', { name: 'Nadia R' })).toBeVisible()
    expect(await rows('select phone from public.students')).toEqual([{ phone: null }])

    await press('Archive')
    await submit('Archive student', {}, 'Archive student')
    expect(await screen.findByText('(archived)')).toBeVisible()
    await userEvent.click(screen.getByRole('link', { name: 'All students' }))
    expect(await screen.findByText('No matching students')).toBeVisible()
    await userEvent.selectOptions(screen.getByLabelText('Show'), 'Archived')
    await userEvent.type(screen.getByLabelText('Search'), 'phys')
    await userEvent.click(await screen.findByRole('link', { name: 'Nadia R' }))
    await press('Restore')
    await submit('Restore student', {}, 'Restore student')
    await waitFor(() => expect(screen.queryByText('(archived)')).not.toBeInTheDocument())

    await press('Delete')
    await submit('Delete student', {}, 'Delete student')
    await waitFor(() => expect(router.state.location.pathname).toBe('/tuition/students'))
    expect(await screen.findByText('No students yet')).toBeVisible()
    expect(await rows('select 1 from public.students')).toEqual([])
  })
})

describe('student cards', () => {
  const listed = async (name: string) => within((await screen.findByRole('link', { name })).closest('li') as HTMLElement)
  it('ticks the class of today and takes it back', async () => {
    await student({ name: 'Karim', fee_classes: 12, count_from: '2026-12-01', classes_before: 4 })
    await openApp(server, '/tuition/students', AMINA)
    expect((await listed('Karim')).getByText('8 classes left, then ৳3,000')).toBeVisible()
    await press('Class today with Karim')
    expect(await screen.findByText('7 classes left, then ৳3,000')).toBeVisible()
    expect(await rows('select class_on::text as day, status from public.attendance')).toEqual([{ day: '2026-12-27', status: 'present' }])
    await waitFor(() => expect(screen.getByRole('button', { name: 'Class today with Karim' })).toBeEnabled())
    await press('Class today with Karim')
    expect(await screen.findByText('8 classes left, then ৳3,000')).toBeVisible()
    expect(await rows('select 1 from public.attendance')).toEqual([])
  })

  it('takes a payment, and says when nothing is unpaid', async () => {
    const id = await student({ name: 'Karim' })
    await student({ name: 'Rahim' })
    await add('tuition_dues', { student_id: id, month: '2026-12-01', amount: 3000 })
    await openApp(server, '/tuition/students', AMINA)
    expect((await listed('Karim')).getByText('৳3,000 unpaid')).toBeVisible()
    expect((await listed('Rahim')).queryByRole('button', { name: /payment/ })).not.toBeInTheDocument()
    await press('Record payment from Karim')
    await submit('Payment from Karim', {}, 'Save payment')
    await waitFor(async () => expect((await listed('Karim')).getByText('Nothing unpaid')).toBeVisible())
    expect(await rows('select amount::int from public.tuition_payments')).toEqual([{ amount: 3000 }])
  })

  it('leads to the attendance page when a day has more than one class or a cancelled one', async () => {
    const two = await student({ name: 'Karim' })
    const off = await student({ name: 'Rahim' })
    for (const starts_at of ['09:00', '17:00']) await add('class_schedules', { student_id: two, weekday: 0, starts_at, minutes: 60 })
    await add('attendance', { student_id: off, class_on: '2026-12-27', status: 'cancelled' })
    await openApp(server, '/tuition/students', AMINA)
    expect((await listed('Karim')).getByRole('link', { name: '2 classes today' })).toHaveAttribute('href', '/tuition/attendance')
    expect((await listed('Rahim')).getByRole('link', { name: 'Today: I cancelled' })).toBeVisible()
  })

  it('takes the tick back and says so when it could not be saved', async () => {
    await student({ name: 'Karim' })
    await openApp(server, '/tuition/students', AMINA)
    await screen.findByRole('button', { name: 'Class today with Karim' })
    server.auth.state.offline = true
    await press('Class today with Karim')
    expect(await screen.findByRole('alert')).toHaveTextContent('could not reach the server')
    expect(screen.getByRole('button', { name: 'Class today with Karim' })).toHaveAttribute('aria-pressed', 'false')
  })
})

describe('schedule and attendance', () => {
  it('plans weekly classes and refuses a duplicate time', async () => {
    const id = await student()
    await openApp(server, `/tuition/students/${id}`, AMINA)
    await press('Add class')
    await submit('Add weekly class', { Day: 'Sunday', 'Starts at': '17:30', 'Length in minutes': '90' }, 'Save class')
    expect(await screen.findByText('Sunday at 17:30')).toBeVisible()
    await press('Add class')
    const box = await dialog('Add weekly class')
    await userEvent.clear(within(box).getByLabelText('Starts at'))
    await userEvent.type(within(box).getByLabelText('Starts at'), '17:30')
    await press('Save class', box)
    expect(await within(box).findByRole('alert')).toHaveTextContent('already has a class at that time')
    await press('Close', box)
    await press('Edit class: Sunday at 17:30')
    await submit('Edit weekly class', { Day: 'Monday' }, 'Save class')
    await press('Delete class: Monday at 17:30')
    await submit('Delete weekly class', {}, 'Delete weekly class')
    expect(await screen.findByText('No weekly classes yet.')).toBeVisible()
  })

  it('marks, changes and clears attendance for one day, including extra classes', async () => {
    const id = await student()
    await student({ name: 'Omar' })
    await add('class_schedules', { student_id: id, weekday: 0, starts_at: '17:30', minutes: 60 })
    await openApp(server, '/tuition', AMINA)
    await press('Mark a cancelled class')
    const group = await screen.findByRole('group', { name: 'Attendance for Nadia at 17:30' })
    await press('Present', group)
    await waitFor(() => expect(within(group).getByRole('button', { name: 'Present' })).toHaveAttribute('aria-pressed', 'true'))
    await press('Student cancelled', group)
    await waitFor(() => expect(within(group).getByRole('button', { name: 'Student cancelled' })).toHaveAttribute('aria-pressed', 'true'))
    expect(await rows('select status, class_on::text from public.attendance')).toEqual([{ status: 'absent', class_on: '2026-12-27' }])
    await press('Student cancelled', group)
    await waitFor(async () => expect(await rows('select 1 from public.attendance')).toEqual([]))

    await userEvent.click(within(screen.getByRole('navigation', { name: 'Tuition' })).getByRole('link', { name: 'Attendance' }))
    await press('Mark a cancelled class')
    const extra = await screen.findByRole('group', { name: 'Attendance for Omar' })
    await press('I cancelled', extra)
    await waitFor(async () => expect(await rows('select status, starts_at from public.attendance')).toEqual([{ status: 'cancelled', starts_at: null }]))

    // A student with a class on that day can have an extra one too, but only one.
    const choice = () => screen.queryByLabelText('Record an extra class for')
    expect([...(choice()?.querySelectorAll('option') ?? [])].map((option) => option.textContent)).toEqual(['Choose a student', 'Nadia'])
    await userEvent.selectOptions(screen.getByLabelText('Record an extra class for'), 'Nadia')
    expect(await screen.findByRole('group', { name: 'Attendance for Nadia' })).toBeVisible()
    expect(screen.getByRole('group', { name: 'Attendance for Nadia at 17:30' })).toBeVisible()
    expect(choice()).toBeNull()

    // Any other day has everybody too, without a timetable.
    await press('Saturday 26 December')
    expect(await screen.findByRole('button', { name: 'Sunday 27 December, has entries' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: 'Saturday 26 December' })).toHaveAttribute('aria-pressed', 'true')
    expect(await screen.findByRole('button', { name: 'Class with Omar' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('heading', { name: /^Saturday.* 26 December 2026$/ })).toBeVisible()
  })

  it('shows every student of today, and one tick records the class', async () => {
    for (const name of ['Omar', 'Tasnim']) await student({ name })
    await student({ name: 'Left', active: false })
    await student({ name: 'Later', joined_on: '2027-01-05' })
    const id = await student()
    await add('class_schedules', { student_id: id, weekday: 0, starts_at: '17:30', minutes: 60 })
    await openApp(server, '/tuition/attendance', AMINA)
    expect(await screen.findByText('Tick everyone who had a class.')).toBeVisible()
    const ticks = () => screen.getAllByRole('button', { name: /^Class with/ })
    expect(ticks().map((tick) => tick.getAttribute('aria-label'))).toEqual(['Class with Nadia at 17:30', 'Class with Omar', 'Class with Tasnim'])

    // Two in a row, without waiting for the first.
    await userEvent.click(screen.getByRole('button', { name: 'Class with Omar' }))
    await userEvent.click(screen.getByRole('button', { name: 'Class with Nadia at 17:30' }))
    expect(screen.getByText('2 classes taken')).toBeVisible()
    const saved = () => rows("select s.name, a.status, a.class_on::text, a.starts_at::text from public.attendance a join public.students s on s.id = a.student_id order by s.name")
    await waitFor(async () =>
      expect(await saved()).toEqual([
        { name: 'Nadia', status: 'present', class_on: '2026-12-27', starts_at: '17:30:00' },
        { name: 'Omar', status: 'present', class_on: '2026-12-27', starts_at: null },
      ]),
    )
    // A second tap takes it back.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Class with Omar' })).toBeEnabled())
    await userEvent.click(screen.getByRole('button', { name: 'Class with Omar' }))
    await waitFor(async () => expect(await saved()).toHaveLength(1))
    await waitFor(() => expect(screen.getByText('1 class taken')).toBeVisible())

    // What could not be saved does not look saved.
    server.auth.state.offline = true
    await userEvent.click(screen.getByRole('button', { name: 'Class with Tasnim' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/^Tasnim: /)
    expect(screen.getByRole('button', { name: 'Class with Tasnim' })).toHaveAttribute('aria-pressed', 'false')
  })
})

describe('notes', () => {
  it('are written on the page of the student', async () => {
    const id = await student({ notes: 'Old' })
    await openApp(server, `/tuition/students/${id}`, AMINA)
    const notes = await screen.findByRole('textbox', { name: 'Notes' })
    expect(screen.queryByRole('button', { name: 'Save notes' })).toBeNull()
    await userEvent.type(notes, ' and new')
    await press('Save notes')
    await waitFor(async () => expect(await rows('select notes from public.students')).toEqual([{ notes: 'Old and new' }]))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Save notes' })).toBeNull())
    // What could not be saved stays as it was typed.
    server.auth.state.offline = true
    await userEvent.type(notes, '!')
    await press('Save notes')
    expect(await screen.findByRole('alert')).toBeVisible()
    expect(notes).toHaveValue('Old and new!')
  })
})

describe('fees and payments', () => {
  it('takes a payment on the overview, for a fee of any month', async () => {
    const id = await student()
    await add('tuition_dues', { student_id: id, month: '2026-09-01', amount: 2500 })
    await openApp(server, '/tuition', AMINA)
    const unpaid = await card('Unpaid fees')
    expect(within(unpaid).queryByRole('button', { name: /^(Edit|Delete)/ })).toBeNull()
    await press('Record payment: Nadia, September 2026')
    await submit('Payment from Nadia', {}, 'Save payment')
    expect(await within(unpaid).findByText('Nothing is unpaid.')).toBeVisible()
    expect(await rows('select amount::float from public.tuition_payments')).toEqual([{ amount: 2500 }])
  })

  it('counts classes up to the fee, shows it as unpaid, and starts again', async () => {
    const id = await student()
    await openApp(server, `/tuition/students/${id}`, AMINA)
    await press('Edit')
    await userEvent.selectOptions(within(await dialog('Edit student')).getByLabelText('Fee is for'), 'A number of classes')
    const wrong = submit('Edit student', { 'Classes in one fee': '3', 'Count classes from': '2026-12-01', 'Classes to add to the count': '3' }, 'Save student')
    await expect(wrong).rejects.toThrow(/Still open/)
    expect(screen.getByText('Enter 0 or more, but less than the classes in one fee.')).toBeVisible()
    await submit('Edit student', { 'Classes to add to the count': '1' }, 'Save student')
    await waitFor(async () => expect(within(await card('Summary')).getByText('1 / 3')).toBeVisible())
    await add('attendance', { student_id: id, class_on: '2026-12-20', status: 'present' })

    const tabs = within(screen.getByRole('navigation', { name: 'Tuition' }))
    await userEvent.click(tabs.getByRole('link', { name: 'Attendance' }))
    expect(await screen.findByText('2 / 3')).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: 'Class with Nadia' }))
    expect(await screen.findByText('0 / 3')).toBeVisible()

    await userEvent.click(tabs.getByRole('link', { name: 'Students' }))
    expect(await screen.findByText('0 of 3 classes taken')).toBeInTheDocument()
    expect(screen.getByText('3 classes left, then ৳3,000')).toBeVisible()
    expect(screen.getByText(/3,000.* unpaid$/)).toBeVisible()

    // The history is in months of three classes.
    await userEvent.click(screen.getByRole('link', { name: 'Nadia' }))
    const history = await card('Attendance history')
    const parts = [...history.querySelectorAll('summary')].map((part) => part.textContent)
    expect(parts).toEqual([expect.stringMatching(/^Month 02.*0 \/ 3$/), expect.stringMatching(/^Month 0120 Dec to 27 Dec3 \/ 3.*3,000.* unpaid$/)])
    expect([...history.querySelectorAll('li')].map((line) => line.textContent)).toEqual(['220 Dec 2026', '327 Dec 2026'])

    await userEvent.click(tabs.getByRole('link', { name: 'Fees' }))
    const fees = await card('Unpaid')
    expect(within(fees).getByText(/^3 classes to 27 Dec 2026 · Unpaid, due 27 Dec$/)).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Charge monthly fees' })).toBeNull()
    expect(within(fees).queryByRole('button', { name: /^Delete fee/ })).toBeNull()
    await press('Record payment: Nadia, 3 classes to 27 Dec 2026')
    await submit('Payment from Nadia', {}, 'Save payment')
    expect(await within(await card('Paid fees, December 2026')).findByText(/ · Paid$/)).toBeVisible()
    expect(await rows('select amount::float from public.transactions')).toEqual([{ amount: 3000 }])
  })

  it('charges the month once, takes part payments, and adds each payment to Money', async () => {
    await student()
    await student({ name: 'No fee', monthly_fee: null })
    await openApp(server, '/tuition/fees', AMINA)
    await press('Charge monthly fees')
    expect(await screen.findByText('1 fee added.')).toBeVisible()
    await press('Charge monthly fees')
    expect(await screen.findByText(/already charged/)).toBeVisible()
    const fees = await card('Unpaid')
    expect(within(fees).getByText('December 2026 · Unpaid, overdue since 10 Dec')).toBeVisible()

    await press('Record payment: Nadia, December 2026')
    expect(within(await dialog('Payment from Nadia')).getByLabelText('Amount in BDT')).toHaveValue('3000')
    await submit('Payment from Nadia', { 'Amount in BDT': '1000.10', 'Payment method': 'Mobile Banking', Note: 'first part' }, 'Save payment')
    expect(await within(fees).findByText(/৳1,000.1 paid, overdue/)).toBeVisible()
    expect(await rows('select amount, notes, payment_method from public.transactions')).toEqual([{ amount: '1000.10', notes: 'Tuition: Nadia', payment_method: 'mobile_banking' }])

    await press('Edit payment: Nadia, 27 Dec 2026')
    await submit('Payment from Nadia', { 'Amount in BDT': '3000' }, 'Save payment')
    expect(await within(await card('Paid fees, December 2026')).findByText('December 2026 · Paid')).toBeVisible()
    await press('Delete payment: Nadia, 27 Dec 2026')
    await submit('Delete payment', {}, 'Delete payment')
    expect(await within(fees).findByText(/Unpaid, overdue/)).toBeVisible()
    expect(await rows('select 1 from public.transactions')).toEqual([])

    await press('Edit fee: Nadia, December 2026')
    await submit('Fee for December 2026', { 'Amount in BDT': '2500' }, 'Save fee')
    expect(await within(fees).findByText('৳2,500')).toBeVisible()
    await press('Delete fee: Nadia, December 2026')
    await submit('Delete fee', {}, 'Delete fee')
    expect(await screen.findByText(/No fees for this month yet/)).toBeVisible()
  })

  it('shows earlier unpaid months, and refuses a second fee for one month', async () => {
    const id = await student()
    await add('tuition_dues', { student_id: id, month: '2026-11-01', amount: 3000, due_on: '2026-11-10' })
    const view = await openApp(server, '/tuition/fees', AMINA)
    expect(within(await card('Unpaid')).getByText(/November 2026 · Unpaid/)).toBeVisible()
    view.unmount()
    await openApp(server, `/tuition/students/${id}`, AMINA)
    await press('Add fee')
    const box = await dialog('Add monthly fee')
    const month = within(box).getByLabelText('Month')
    await userEvent.clear(month)
    await userEvent.type(month, '2026-11')
    await press('Save fee', box)
    expect(await within(box).findByRole('alert')).toHaveTextContent('already has a fee for that month')
  })
})

describe('income reports', () => {
  it('totals each month and student, keeps currencies apart, and exports what it shows', async () => {
    const id = await student()
    const abroad = await student({ name: '=Eve', currency: 'USD', monthly_fee: 50 })
    await add('tuition_dues', { student_id: id, month: '2026-11-01', amount: 4000 })
    await add('tuition_payments', { student_id: id, amount: 2000.1, paid_on: '2026-11-30' })
    await add('tuition_payments', { student_id: id, amount: 500.2, paid_on: '2026-12-01' })
    await add('tuition_payments', { student_id: id, amount: 999, paid_on: '2025-12-31' })
    await add('tuition_payments', { student_id: abroad, amount: 50, paid_on: '2026-12-02' })
    const saved: Blob[] = []
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: (blob: Blob) => (saved.push(blob), 'blob:x'), revokeObjectURL: () => undefined }))
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)

    await openApp(server, '/tuition/reports', AMINA)
    const months = await card('By month')
    expect(within(months).getByRole('row', { name: 'November ৳2,000.1 ৳4,000 ৳500.7' })).toBeVisible()
    expect(within(months).getByRole('row', { name: 'Total ৳2,500.3 ৳4,000 ৳500.7' })).toBeVisible()
    expect(within(await card('By student')).getByRole('row', { name: 'Nadia 2 ৳2,500.3' })).toBeVisible()
    await userEvent.selectOptions(screen.getByLabelText('Currency'), 'USD')
    expect(await screen.findByText('US$50.00 received')).toBeVisible()
    await press('Export CSV')
    expect(new Uint8Array((await saved[0]?.arrayBuffer()) ?? new ArrayBuffer()).slice(0, 3)).toEqual(new Uint8Array([0xef, 0xbb, 0xbf]))
    expect(await saved[0]?.text()).toBe('"Month","Student","Currency","Received","Payments"\r\n"2026-12","\'=Eve","USD","50","1"')
    await userEvent.selectOptions(screen.getByLabelText('Year'), '2025')
    expect(await screen.findByText('৳999 received')).toBeVisible()
  })
})

describe('privacy and failures', () => {
  it('shows nothing of one person to another, even with the exact address', async () => {
    const id = await student()
    await openApp(server, `/tuition/students/${id}`, RAFI)
    expect(await screen.findByText('Student not found')).toBeVisible()
    await userEvent.click(screen.getByRole('link', { name: 'Students' }))
    expect(await screen.findByText('No students yet')).toBeVisible()
    expect(document.body).not.toHaveTextContent('Nadia')
  })

  it('asks a visitor to sign in, then returns to the page', async () => {
    const { router } = await openApp(server, '/tuition/fees')
    await userEvent.type(await screen.findByLabelText('Email'), AMINA)
    await userEvent.type(screen.getByLabelText('Password'), PASSWORD)
    await press('Sign in')
    expect(await screen.findByRole('heading', { name: 'Paid fees, December 2026' })).toBeVisible()
    expect(router.state.location.pathname).toBe('/tuition/fees')
  })

  it('explains a lost connection, keeps what was typed, and recovers', async () => {
    await openApp(server, '/tuition/students', AMINA)
    await press('Add student')
    const box = await dialog('Add student')
    await userEvent.type(within(box).getByLabelText('Name'), 'Karim')
    server.auth.state.offline = true
    await press('Add student', box)
    expect(await within(box).findByRole('alert')).toHaveTextContent('could not reach the server')
    expect(within(box).getByLabelText('Name')).toHaveValue('Karim')
    server.auth.state.offline = false
    await press('Add student', box)
    expect(await screen.findByRole('heading', { name: 'Karim' })).toBeVisible()
  })

  it('reads every student when there are more than one page of them', async () => {
    await server.database.as(amina, (tx) => tx.exec("insert into public.students (name) select 'S' || lpad(n::text, 4, '0') from generate_series(1, 1005) n"))
    await openApp(server, '/tuition', AMINA)
    expect(await screen.findByText('1005')).toBeVisible()
  })
})
