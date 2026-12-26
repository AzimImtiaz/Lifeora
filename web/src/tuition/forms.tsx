import { Field, Form, Select, TextArea } from '../components/form'
import { PaymentMethodSelect } from '../money/forms'
import { userMessage } from '../lib/useRemote'
import type { Due, Payment, PaymentInput, Schedule, ScheduleInput, Student, StudentInput } from './api'
import { WEEKDAYS, shortTime } from './shared'
import { MONEY_ERROR, money, monthOf, CURRENCIES, type PaymentMethod } from '../lib/amounts'

const orNull = (value: string | undefined) => value?.trim() || null
/** Runs a save and turns a failure into the message the form shows. */
const attempt = async (work: () => Promise<void>) => work().then(() => undefined, userMessage)

export function StudentForm({ student, currency, currencyLocked, onSave }: { student?: Student; currency: string; currencyLocked?: boolean; onSave: (input: StudentInput) => Promise<void> }) {
  return (
    <Form
      submitLabel={student ? 'Save student' : 'Add student'}
      validate={(v) => ({
        name: v.name?.trim() ? undefined : 'Enter the student’s name.',
        email: !v.email?.trim() || /^[^\s@]+@[^\s@]+$/.test(v.email.trim()) ? undefined : 'Enter a valid email address, or leave it empty.',
        monthly_fee: !v.monthly_fee?.trim() || money(v.monthly_fee) ? undefined : MONEY_ERROR,
        fee_due_day: /^([1-9]|1\d|2[0-8])$/.test(v.fee_due_day ?? '') ? undefined : 'Enter a day from 1 to 28.',
      })}
      onSubmit={(v) =>
        attempt(() =>
          onSave({
            name: v.name?.trim() ?? '',
            subject: orNull(v.subject),
            phone: orNull(v.phone),
            email: orNull(v.email),
            guardian_name: orNull(v.guardian_name),
            guardian_phone: orNull(v.guardian_phone),
            address: orNull(v.address),
            monthly_fee: money(v.monthly_fee) ?? null,
            fee_due_day: Number(v.fee_due_day),
            currency: v.currency ?? currency,
            joined_on: orNull(v.joined_on),
            notes: v.notes?.trim() ?? '',
          }),
        )
      }
    >
      {(errors) => (
        <>
          <Field label="Name" name="name" maxLength={200} defaultValue={student?.name} error={errors.name} />
          <Field label="Subject or class" name="subject" maxLength={200} defaultValue={student?.subject ?? ''} />
          <div className="field-row">
            <Field label="Phone" name="phone" type="tel" maxLength={200} defaultValue={student?.phone ?? ''} />
            <Field label="Email" name="email" type="email" maxLength={254} defaultValue={student?.email ?? ''} error={errors.email} />
          </div>
          <div className="field-row">
            <Field label="Guardian name" name="guardian_name" maxLength={200} defaultValue={student?.guardian_name ?? ''} />
            <Field label="Guardian phone" name="guardian_phone" type="tel" maxLength={200} defaultValue={student?.guardian_phone ?? ''} />
          </div>
          <Field label="Address" name="address" maxLength={200} defaultValue={student?.address ?? ''} />
          <div className="field-row">
            <Field label="Monthly fee" name="monthly_fee" inputMode="decimal" defaultValue={student?.monthly_fee ?? ''} error={errors.monthly_fee} />
            {currencyLocked ? (
              <Field label="Currency" name="currency" readOnly defaultValue={student?.currency} hint="Fixed once there are fees or payments." />
            ) : (
              <Select label="Currency" name="currency" defaultValue={student?.currency ?? currency}>
                {CURRENCIES.map((code) => (
                  <option key={code}>{code}</option>
                ))}
              </Select>
            )}
          </div>
          <div className="field-row">
            <Field label="Fee due day of the month" name="fee_due_day" inputMode="numeric" defaultValue={student?.fee_due_day ?? 10} error={errors.fee_due_day} />
            <Field label="Joined on" name="joined_on" type="date" defaultValue={student?.joined_on ?? ''} />
          </div>
          <TextArea label="Notes" name="notes" maxLength={10000} defaultValue={student?.notes} />
        </>
      )}
    </Form>
  )
}

export function ScheduleForm({ schedule, onSave }: { schedule?: Schedule; onSave: (input: ScheduleInput) => Promise<void> }) {
  return (
    <Form
      submitLabel="Save class"
      validate={(v) => ({
        starts_at: v.starts_at ? undefined : 'Choose a start time.',
        minutes: /^\d+$/.test(v.minutes ?? '') && Number(v.minutes) >= 1 && Number(v.minutes) <= 1440 ? undefined : 'Enter the length in minutes.',
      })}
      onSubmit={(v) => attempt(() => onSave({ weekday: Number(v.weekday), starts_at: v.starts_at ?? '', minutes: Number(v.minutes) }))}
    >
      {(errors) => (
        <>
          <Select label="Day" name="weekday" defaultValue={schedule?.weekday ?? 0}>
            {WEEKDAYS.map((day, index) => (
              <option key={day} value={index}>
                {day}
              </option>
            ))}
          </Select>
          <div className="field-row">
            <Field label="Starts at" name="starts_at" type="time" defaultValue={shortTime(schedule?.starts_at ?? '17:00')} error={errors.starts_at} />
            <Field label="Length in minutes" name="minutes" inputMode="numeric" defaultValue={schedule?.minutes ?? 60} error={errors.minutes} />
          </div>
        </>
      )}
    </Form>
  )
}

/** With one student the choice is hidden; when editing it is fixed. */
export function PaymentForm({ students, payment, amount, today, onSave }: { students: Student[]; payment?: Payment; amount?: number; today: string; onSave: (input: PaymentInput) => Promise<void> }) {
  return (
    <Form
      submitLabel="Save payment"
      validate={(v) => ({ amount: money(v.amount) ? undefined : MONEY_ERROR, paid_on: v.paid_on ? undefined : 'Choose the date.' })}
      onSubmit={(v) => attempt(() => onSave({ student_id: v.student_id ?? '', amount: money(v.amount) ?? 0, paid_on: v.paid_on ?? '', payment_method: (v.payment_method || null) as PaymentMethod | null, notes: v.notes?.trim() ?? '' }))}
    >
      {(errors) => (
        <>
          {students.length === 1 ? (
            <input type="hidden" name="student_id" value={students[0]?.id} />
          ) : (
            <Select label="Student" name="student_id">
              {students.map((student) => (
                <option key={student.id} value={student.id}>
                  {student.name} ({student.currency})
                </option>
              ))}
            </Select>
          )}
          <div className="field-row">
            <Field
              label={students.length === 1 ? `Amount in ${students[0]?.currency ?? ''}` : 'Amount'}
              name="amount"
              inputMode="decimal"
              defaultValue={payment?.amount ?? amount ?? ''}
              error={errors.amount}
            />
            <Field label="Paid on" name="paid_on" type="date" defaultValue={payment?.paid_on ?? today} error={errors.paid_on} />
          </div>
          <PaymentMethodSelect value={payment ? payment.payment_method : 'cash'} />
          <Field label="Note" name="notes" maxLength={1000} defaultValue={payment?.notes ?? ''} />
          <p className="muted">Payments settle the oldest unpaid month first, and are added to Money as income.</p>
        </>
      )}
    </Form>
  )
}

export function DueForm({ due, student, today, onSave }: { due?: Due; student: Student; today: string; onSave: (input: { month: string; amount: number; due_on: string | null }) => Promise<void> }) {
  return (
    <Form
      submitLabel="Save fee"
      validate={(v) => ({ amount: money(v.amount) ? undefined : MONEY_ERROR, month: due || /^\d{4}-\d{2}$/.test(v.month ?? '') ? undefined : 'Choose a month.' })}
      onSubmit={(v) => attempt(() => onSave({ month: due?.month ?? `${v.month ?? ''}-01`, amount: money(v.amount) ?? 0, due_on: orNull(v.due_on) }))}
    >
      {(errors) => (
        <>
          {!due && <Field label="Month" name="month" type="month" defaultValue={monthOf(today).slice(0, 7)} error={errors.month} />}
          <div className="field-row">
            <Field label={`Amount in ${student.currency}`} name="amount" inputMode="decimal" defaultValue={due?.amount ?? student.monthly_fee ?? ''} error={errors.amount} />
            <Field label="Due on" name="due_on" type="date" defaultValue={due?.due_on ?? ''} />
          </div>
        </>
      )}
    </Form>
  )
}
