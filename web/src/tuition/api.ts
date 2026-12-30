import type { SupabaseClient } from '@supabase/supabase-js'
import type { PaymentMethod } from '../lib/amounts'
import { all, check } from '../lib/database'

export interface StudentInput {
  name: string
  subject: string | null
  phone: string | null
  email: string | null
  guardian_name: string | null
  guardian_phone: string | null
  address: string | null
  monthly_fee: number | null
  fee_due_day: number
  /** The fee is for this many classes. Empty: for a month. */
  fee_classes: number | null
  count_from: string | null
  /** Classes of the first round that have no entry of their own. */
  classes_before: number
  currency: string
  joined_on: string | null
  notes: string
}
export interface Student extends StudentInput {
  id: string
  active: boolean
  /** First days of the months of classes before `count_from`. */
  earlier_months: string[]
}
export interface ScheduleInput {
  weekday: number
  starts_at: string
  minutes: number
}
export interface Schedule extends ScheduleInput {
  id: string
  student_id: string
}
export type AttendanceStatus = 'present' | 'absent' | 'cancelled'
export interface AttendanceInput {
  student_id: string
  class_on: string
  starts_at: string | null
  status: AttendanceStatus
}
export interface Attendance extends AttendanceInput {
  id: string
}
export interface Due {
  id: string
  student_id: string
  month: string
  due_on: string | null
  amount: number
  paid: number
  outstanding: number
  /** 0 for a monthly fee, otherwise the number of a completed round of classes. */
  round: number
  classes: number | null
}
/** How far a student is in the round that runs now. */
export interface ClassCount {
  student_id: string
  classes: number
  taken: number
}
export interface PaymentInput {
  student_id: string
  amount: number
  paid_on: string
  payment_method: PaymentMethod | null
  notes: string
}
export interface Payment extends PaymentInput {
  id: string
}
export interface Balance {
  student_id: string
  outstanding: number
}
export interface Income {
  month: string
  student_id: string
  student_name: string
  currency: string
  received: number
  payments: number
}

const STUDENT = 'id, name, subject, phone, email, guardian_name, guardian_phone, address, monthly_fee, fee_due_day, fee_classes, count_from, classes_before, earlier_months, currency, joined_on, active, notes'
const DUE = 'id, student_id, month, due_on, amount, paid, outstanding, round, classes'
const nextMonth = (month: string) => {
  const [year = 0, number = 0] = month.split('-').map(Number)
  return number === 12 ? `${year + 1}-01-01` : `${year}-${String(number + 1).padStart(2, '0')}-01`
}

/** All reads and writes for tuition. The database limits every one of them to the signed-in user. */
export function createTuitionApi(client: SupabaseClient) {
  const table = (name: string) => client.from(name)
  const remove = async (name: string, id: string) => void check(await table(name).delete().eq('id', id))
  return {
    defaultCurrency: async () => (check(await table('profiles').select('currency').single()) as { currency: string }).currency,

    students: () => all<Student>((from, to) => table('students').select(STUDENT).order('name').order('id').range(from, to)),
    student: async (id: string) => (check(await table('students').select(STUDENT).eq('id', id)) as Student[])[0] ?? null,
    addStudent: async (input: StudentInput) => (check(await table('students').insert(input).select('id').single()) as { id: string }).id,
    updateStudent: async (id: string, input: Partial<StudentInput> & { active?: boolean }) => void check(await table('students').update(input).eq('id', id)),
    removeStudent: (id: string) => remove('students', id),

    schedules: () => all<Schedule>((from, to) => table('class_schedules').select('id, student_id, weekday, starts_at, minutes').order('weekday').order('starts_at').order('id').range(from, to)),
    addSchedule: async (student_id: string, input: ScheduleInput) =>
      void check(await table('class_schedules').insert({ ...input, student_id }), 'This student already has a class at that time.'),
    updateSchedule: async (id: string, input: ScheduleInput) => void check(await table('class_schedules').update(input).eq('id', id), 'This student already has a class at that time.'),
    removeSchedule: (id: string) => remove('class_schedules', id),

    attendanceOn: (day: string) => all<Attendance>((from, to) => table('attendance').select('id, student_id, class_on, starts_at, status').eq('class_on', day).order('id').range(from, to)),
    /** The days from one to another that have an entry. */
    daysMarked: async (first: string, last: string) =>
      new Set((await all<{ class_on: string }>((from, to) => table('attendance').select('class_on').gte('class_on', first).lte('class_on', last).order('id').range(from, to))).map((row) => row.class_on)),
    attendanceOf: (student: string) =>
      all<Attendance>((from, to) =>
        table('attendance').select('id, student_id, class_on, starts_at, status').eq('student_id', student).order('class_on', { ascending: false }).order('id').range(from, to),
      ),
    mark: async (input: AttendanceInput) => void check(await table('attendance').upsert(input, { onConflict: 'user_id,student_id,class_on,starts_at' })),
    unmark: (id: string) => remove('attendance', id),

    chargeMonth: async (month: string) => check(await client.rpc('charge_monthly_fees', { for_month: month })) as number,
    dues: (month: string) => all<Due>((from, to) => table('tuition_due_status').select(DUE).eq('month', month).order('id').range(from, to)),
    unpaidDues: () => all<Due>((from, to) => table('tuition_due_status').select(DUE).gt('outstanding', 0).order('month').order('round').order('id').range(from, to)),
    duesOf: (student: string) => all<Due>((from, to) => table('tuition_due_status').select(DUE).eq('student_id', student).order('month', { ascending: false }).order('round', { ascending: false }).range(from, to)),
    duesIn: (year: number) =>
      all<Due>((from, to) => table('tuition_due_status').select(DUE).gte('month', `${year}-01-01`).lt('month', `${year + 1}-01-01`).order('month').order('id').range(from, to)),
    addDue: async (input: { student_id: string; month: string; amount: number; due_on: string | null }) =>
      void check(await table('tuition_dues').insert(input), 'This student already has a fee for that month. Edit it instead.'),
    updateDue: async (id: string, input: { amount: number; due_on: string | null }) => void check(await table('tuition_dues').update(input).eq('id', id)),
    removeDue: (id: string) => remove('tuition_dues', id),

    classCounts: () => all<ClassCount>((from, to) => table('class_counts').select('student_id, classes, taken').order('student_id').range(from, to)),
    balances: () => all<Balance>((from, to) => table('student_balances').select('student_id, outstanding').order('student_id').range(from, to)),
    payments: (month: string) =>
      all<Payment>((from, to) =>
        table('tuition_payments').select('id, student_id, amount, paid_on, payment_method, notes').gte('paid_on', month).lt('paid_on', nextMonth(month)).order('paid_on', { ascending: false }).order('id').range(from, to),
      ),
    paymentsOf: (student: string) =>
      all<Payment>((from, to) => table('tuition_payments').select('id, student_id, amount, paid_on, payment_method, notes').eq('student_id', student).order('paid_on', { ascending: false }).order('id').range(from, to)),
    addPayment: async (input: PaymentInput) => void check(await table('tuition_payments').insert(input)),
    updatePayment: async (id: string, input: Omit<PaymentInput, 'student_id'>) => void check(await table('tuition_payments').update(input).eq('id', id)),
    removePayment: (id: string) => remove('tuition_payments', id),

    income: (year: number) =>
      all<Income>((from, to) =>
        table('tuition_income')
          .select('month, student_id, student_name, currency, received, payments')
          .gte('month', `${year}-01-01`)
          .lt('month', `${year + 1}-01-01`)
          .order('month')
          .order('student_id')
          .range(from, to),
      ),
  }
}

export type TuitionApi = ReturnType<typeof createTuitionApi>
