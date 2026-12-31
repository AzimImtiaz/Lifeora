import { useState } from 'react'
import { Link } from 'react-router'
import { Field, Form, Select } from '../components/form'
import { Segments } from '../components/Tabs'
import { CURRENCIES, MONEY_ERROR, PAYMENT_METHODS, money, type PaymentMethod } from '../lib/amounts'
import { attempt } from '../lib/useRemote'
import type { Budget, BudgetInput, BudgetPeriod, Category, Entry, EntryInput, EntryType, Goal, GoalInput } from './api'

const amountError = (value: string | undefined) => (money(value) ? undefined : MONEY_ERROR)

export function CurrencySelect({ value }: { value: string }) {
  return (
    <Select label="Currency" name="currency" defaultValue={value}>
      {CURRENCIES.map((code) => (
        <option key={code}>{code}</option>
      ))}
    </Select>
  )
}

/** The amount, one tap on a category, and save. The rest is filled in already and waits behind one line. */
export function EntryForm({ entry, type: fixed, categories, currency, today, onSave }: { entry?: Entry; type?: EntryType; categories: Category[]; currency: string; today: string; onSave: (input: EntryInput) => Promise<void> }) {
  const [type, setType] = useState<EntryType>(entry?.type ?? fixed ?? 'expense')
  // An archived category stays available on the entries that already use it.
  const options = categories.filter((category) => category.type === type && (!category.archived || category.id === entry?.category_id))
  return (
    <Form
      submitLabel="Save entry"
      validate={(v) => ({ amount: amountError(v.amount), occurred_on: v.occurred_on ? undefined : 'Choose the date.' })}
      onSubmit={(v) =>
        attempt(() =>
          onSave({
            type,
            category_id: v.category_id || null,
            amount: money(v.amount) ?? 0,
            currency: v.currency ?? currency,
            occurred_on: v.occurred_on ?? '',
            payment_method: (v.payment_method || null) as PaymentMethod | null,
            notes: v.notes?.trim() ?? '',
          }),
        )
      }
    >
      {(errors) => (
        <>
          {!fixed && <Segments label="Type" options={{ expense: 'Expense', income: 'Income' }} value={type} onChange={setType} />}
          <div className="big-amount">
            <Field label="Amount" name="amount" inputMode="decimal" autoComplete="off" defaultValue={entry?.amount ?? ''} error={errors.amount} />
          </div>
          <fieldset key={type} className="chips" aria-label="Category">
            <legend>Category</legend>
            {[...options.map(({ id, name }) => ({ id, name })), { id: '', name: 'No category' }].map(({ id, name }) => (
              <label key={id}>
                <input type="radio" name="category_id" value={id} defaultChecked={id === (entry?.type === type ? (entry.category_id ?? '') : '')} />
                <span>{name}</span>
              </label>
            ))}
          </fieldset>
          {!options.length && (
            <p className="muted">
              <Link to="/money/categories">Add categories</Link> to see where your money goes.
            </p>
          )}
          <PlaceChips label={type === 'income' ? 'Received in' : 'Paid from'} name="payment_method" value={entry ? entry.payment_method : 'cash'} />
          <Field label="Note" name="notes" maxLength={1000} defaultValue={entry?.notes ?? ''} />
          <details className="history" open={Boolean(entry || errors.occurred_on)}>
            <summary>Date and currency</summary>
            <Field label="Date" name="occurred_on" type="date" defaultValue={entry?.occurred_on ?? today} error={errors.occurred_on} />
            <CurrencySelect value={entry?.currency ?? currency} />
          </details>
        </>
      )}
    </Form>
  )
}

/** Cash, bank or mobile banking with one tap. */
export function PlaceChips({ label, name, value }: { label: string; name: string; value: PaymentMethod | null }) {
  return (
    <fieldset className="chips" aria-label={label}>
      <legend>{label}</legend>
      {Object.entries(PAYMENT_METHODS).map(([method, text]) => (
        <label key={method}>
          <input type="radio" name={name} value={method} defaultChecked={method === value} />
          <span>{text}</span>
        </label>
      ))}
    </fieldset>
  )
}

export function PaymentMethodSelect({ value }: { value: PaymentMethod | null }) {
  return (
    <Select label="Payment method" name="payment_method" defaultValue={value ?? ''}>
      <option value="">Not recorded</option>
      {Object.entries(PAYMENT_METHODS).map(([method, label]) => (
        <option key={method} value={method}>
          {label}
        </option>
      ))}
    </Select>
  )
}

export const BUDGET_PERIODS: Record<BudgetPeriod, string> = { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly', yearly: 'Yearly' }

export function BudgetForm({ budget, categories, currency, onSave }: { budget?: Budget; categories: Category[]; currency: string; onSave: (input: BudgetInput) => Promise<void> }) {
  const options = categories.filter((category) => category.type === 'expense' && (!category.archived || category.id === budget?.category_id))
  return (
    <Form
      submitLabel="Save budget"
      validate={(v) => ({
        amount: amountError(v.amount),
        alert_percent: /^([1-9]\d?|100)$/.test(v.alert_percent ?? '') ? undefined : 'Enter a percentage from 1 to 100.',
      })}
      onSubmit={(v) =>
        attempt(() =>
          onSave({
            category_id: v.category_id || null,
            period: v.period as BudgetPeriod,
            amount: money(v.amount) ?? 0,
            currency: v.currency ?? currency,
            alert_percent: Number(v.alert_percent),
          }),
        )
      }
    >
      {(errors) => (
        <>
          <div className="field-row">
            <Select label="Applies to" name="category_id" defaultValue={budget?.category_id ?? ''}>
              <option value="">All spending</option>
              {options.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </Select>
            <Select label="Repeats" name="period" defaultValue={budget?.period ?? 'monthly'}>
              {Object.entries(BUDGET_PERIODS).map(([period, label]) => (
                <option key={period} value={period}>
                  {label}
                </option>
              ))}
            </Select>
          </div>
          <div className="field-row">
            <Field label="Limit" name="amount" inputMode="decimal" autoComplete="off" defaultValue={budget?.amount ?? ''} error={errors.amount} />
            <CurrencySelect value={budget?.currency ?? currency} />
          </div>
          <Field label="Alert me at (% of the limit)" name="alert_percent" inputMode="numeric" defaultValue={budget?.alert_percent ?? 80} error={errors.alert_percent} />
        </>
      )}
    </Form>
  )
}

export function GoalForm({ goal, currency, onSave }: { goal?: Goal; currency: string; onSave: (input: GoalInput) => Promise<void> }) {
  return (
    <Form
      submitLabel="Save goal"
      validate={(v) => ({ name: v.name?.trim() ? undefined : 'Enter a name.', target: amountError(v.target) })}
      onSubmit={(v) => attempt(() => onSave({ name: v.name?.trim() ?? '', target: money(v.target) ?? 0, currency: v.currency ?? currency, target_on: v.target_on || null }))}
    >
      {(errors) => (
        <>
          <Field label="Name" name="name" maxLength={200} defaultValue={goal?.name} error={errors.name} />
          <div className="field-row">
            <Field label="Target amount" name="target" inputMode="decimal" autoComplete="off" defaultValue={goal?.target ?? ''} error={errors.target} />
            {goal && goal.saved > 0 ? (
              <Field label="Currency" name="currency" readOnly defaultValue={goal.currency} hint="Fixed while the goal holds savings." />
            ) : (
              <CurrencySelect value={goal?.currency ?? currency} />
            )}
          </div>
          <Field label="Target date (optional)" name="target_on" type="date" defaultValue={goal?.target_on ?? ''} />
        </>
      )}
    </Form>
  )
}

export function SavingsForm({ label, currency, today, onSave }: { label: string; currency: string; today: string; onSave: (input: { amount: number; saved_on: string }) => Promise<void> }) {
  return (
    <Form
      submitLabel={label}
      validate={(v) => ({ amount: amountError(v.amount), saved_on: v.saved_on ? undefined : 'Choose the date.' })}
      onSubmit={(v) => attempt(() => onSave({ amount: money(v.amount) ?? 0, saved_on: v.saved_on ?? '' }))}
    >
      {(errors) => (
        <div className="field-row">
          <Field label={`Amount in ${currency}`} name="amount" inputMode="decimal" autoComplete="off" error={errors.amount} />
          <Field label="Date" name="saved_on" type="date" defaultValue={today} error={errors.saved_on} />
        </div>
      )}
    </Form>
  )
}

export function CategoryForm({ category, onSave }: { category?: Category; onSave: (input: Pick<Category, 'name' | 'type'>) => Promise<void> }) {
  return (
    <Form
      submitLabel="Save category"
      validate={(v) => ({ name: v.name?.trim() ? undefined : 'Enter a name.' })}
      onSubmit={(v) => attempt(() => onSave({ name: v.name?.trim() ?? '', type: (category?.type ?? v.type) as EntryType }))}
    >
      {(errors) => (
        <>
          <Field label="Name" name="name" maxLength={200} defaultValue={category?.name} error={errors.name} />
          {!category && (
            <Select label="Used for" name="type">
              <option value="expense">Expenses</option>
              <option value="income">Income</option>
            </Select>
          )}
        </>
      )}
    </Form>
  )
}
