import { Plus, Repeat } from 'lucide-react'
import { useCallback, useState } from 'react'
import { RowActions } from '../components/Phone'
import { Field, Form, Select } from '../components/form'
import { ConfirmButton, ModalButton } from '../components/Modal'
import { RemoteView } from '../components/RemoteView'
import { Segments } from '../components/Tabs'
import { Card, EmptyState, Figures } from '../components/ui'
import { MONEY_ERROR, formatTotals, money, type PaymentMethod } from '../lib/amounts'
import { formatDate, formatMoney } from '../lib/format'
import { attempt, useRemote } from '../lib/useRemote'
import { useToday } from '../lib/useToday'
import type { BillingPeriod, Category, EntryType, Recurring as Item, RecurringInput } from './api'
import { CurrencySelect, PaymentMethodSelect } from './forms'
import { useMoney } from './MoneyLayout'
import { dueLabel } from './shared'

const BILLING: Record<BillingPeriod, string> = { weekly: 'Every week', monthly: 'Every month', yearly: 'Every year' }
const PER_YEAR: Record<BillingPeriod, number> = { weekly: 52, monthly: 12, yearly: 1 }

export function Recurring() {
  const { api, refreshAlerts } = useMoney()
  const today = useToday()
  const [shown, setShown] = useState<'active' | 'paused'>('active')
  const remote = useRemote(
    useCallback(async () => {
      const [items, categories, settings] = await Promise.all([api.recurring(), api.categories(), api.settings()])
      return { items, categories, settings }
    }, [api]),
  )
  const done = async (work: Promise<unknown>, close?: () => void) => {
    await work
    close?.()
    refreshAlerts()
    remote.reload()
  }
  return (
    <RemoteView remote={remote}>
      {({ items, categories, settings }) => {
        const active = items.filter((item) => item.active)
        const perMonth = (type: EntryType) => formatTotals(active.filter((item) => item.type === type).map((item) => ({ currency: item.currency, amount: (item.amount * PER_YEAR[item.billing_period]) / 12 })), settings.currency)
        const list = items.filter((item) => item.active === (shown === 'active'))
        return (
          <div className="stack">
            <div className="toolbar">
              <Segments label="Shown" options={{ active: 'Active', paused: 'Paused' }} value={shown} onChange={setShown} />
              <ModalButton
                className="button primary push"
                title="Add recurring entry"
                label={
                  <>
                    <Plus aria-hidden="true" />
                    Add recurring
                  </>
                }
              >
                {(close) => <RecurringForm categories={categories} currency={settings.currency} today={today} onSave={(input) => done(api.addRecurring(input), close)} />}
              </ModalButton>
            </div>
            {active.length > 0 && (
              <Card title="In an average month">
                <Figures figures={[['Expenses', perMonth('expense')], ['Income', perMonth('income')], ['Due now', active.filter((item) => item.next_due_on && item.next_due_on <= today).length]]} />
              </Card>
            )}
            {list.length ? (
              <Card title={shown === 'active' ? 'Subscriptions and recurring entries' : 'Paused'}>
                <ul className="records">
                  {list.map((item) => {
                    const amount = formatMoney(item.amount, item.currency)
                    const due = item.next_due_on
                    return (
                      <li key={item.id}>
                        <div>
                          <strong>{item.name}</strong>
                          <span>{[`${item.type === 'income' ? 'Income' : 'Expense'}, ${amount}`, BILLING[item.billing_period], categories.find((category) => category.id === item.category_id)?.name].filter(Boolean).join(' · ')}</span>
                          {item.active && due && <span className={due < today ? 'status-text late' : 'status-text'}>{dueLabel(due, today)}</span>}
                        </div>
                        <RowActions
                          name={item.name}
                          main={
                            item.active && due && (
                              <ModalButton className="small-button" label={item.type === 'income' ? 'Received' : 'Paid'} ariaLabel={`Record ${item.name}`} title={`Record ${item.name}`}>
                                {(close) => (
                                  <Form submitLabel="Add to transactions" validate={(v) => ({ paid_on: v.paid_on ? undefined : 'Choose the date.' })} onSubmit={(v) => attempt(() => done(api.recordRecurring(item.id, due, v.paid_on ?? ''), close))}>
                                    {(errors) => (
                                      <>
                                        <p>{`Adds ${amount} to your ${item.type === 'income' ? 'income' : 'expenses'} for the payment due on ${formatDate(due)}, and moves on to the next one.`}</p>
                                        <Field label="Date" name="paid_on" type="date" defaultValue={due < today ? due : today} error={errors.paid_on} />
                                      </>
                                    )}
                                  </Form>
                                )}
                              </ModalButton>
                            )
                          }
                        >
                          <ModalButton className="small-button" label="Edit" ariaLabel={`Edit ${item.name}`} title="Edit recurring entry">
                            {(close) => <RecurringForm item={item} categories={categories} currency={item.currency} today={today} onSave={(input) => done(api.updateRecurring(item.id, input), close)} />}
                          </ModalButton>
                          <ConfirmButton
                            className="small-button"
                            label={item.active ? 'Pause' : 'Resume'}
                            ariaLabel={`${item.active ? 'Pause' : 'Resume'} ${item.name}`}
                            title={item.active ? 'Pause' : 'Resume'}
                            message={item.active ? `${item.name} is no longer shown as due. You can resume it later.` : `${item.name} is active again${due ? `. It is ${dueLabel(due, today).replace(/^./, (letter) => letter.toLowerCase())}; edit the date if that is no longer right` : ''}.`}
                            onConfirm={() => done(api.updateRecurring(item.id, { active: !item.active }))}
                          />
                          <ConfirmButton
                            className="small-button"
                            label="Delete"
                            ariaLabel={`Delete ${item.name}`}
                            title="Delete recurring entry"
                            message={`${item.name} will be deleted. Transactions already recorded are kept.`}
                            onConfirm={() => done(api.removeRecurring(item.id))}
                          />
                        </RowActions>
                      </li>
                    )
                  })}
                </ul>
              </Card>
            ) : (
              <EmptyState icon={Repeat} title={shown === 'active' ? 'No recurring entries yet' : 'Nothing is paused'}>
                {shown === 'active' ? 'Add rent, subscriptions, a salary or anything else that repeats.' : 'Entries you pause are kept here.'}
              </EmptyState>
            )}
            <p className="muted">Nothing is added by itself. When a payment is due it shows here and on the dashboard, and one press adds it to your transactions.</p>
          </div>
        )
      }}
    </RemoteView>
  )
}

function RecurringForm({ item, categories, currency, today, onSave }: { item?: Item; categories: Category[]; currency: string; today: string; onSave: (input: RecurringInput) => Promise<void> }) {
  const [type, setType] = useState<EntryType>(item?.type ?? 'expense')
  const options = categories.filter((category) => category.type === type && (!category.archived || category.id === item?.category_id))
  return (
    <Form
      submitLabel="Save"
      validate={(v) => ({ name: v.name?.trim() ? undefined : 'Enter a name.', amount: money(v.amount) ? undefined : MONEY_ERROR, next_due_on: v.next_due_on ? undefined : 'Choose the date.' })}
      onSubmit={(v) =>
        attempt(() => {
          const next = v.next_due_on ?? ''
          return onSave({
            name: v.name?.trim() ?? '',
            type,
            category_id: v.category_id || null,
            amount: money(v.amount) ?? 0,
            currency: v.currency ?? currency,
            billing_period: v.billing_period as BillingPeriod,
            next_due_on: next,
            // Unchanged dates keep their day, so a payment on the 31st returns to it after a short month.
            billing_day: item && next === item.next_due_on ? item.billing_day : Number(next.slice(8)),
            payment_method: (v.payment_method || null) as PaymentMethod | null,
          })
        })
      }
    >
      {(errors) => (
        <>
          <Field label="Name" name="name" maxLength={200} defaultValue={item?.name} error={errors.name} placeholder="Rent, internet, salary" />
          <div className="field-row">
            <Select label="Type" name="type" value={type} onChange={(event) => setType(event.target.value as EntryType)}>
              <option value="expense">Expense</option>
              <option value="income">Income</option>
            </Select>
            <Select key={type} label="Category" name="category_id" defaultValue={item?.type === type ? (item.category_id ?? '') : ''}>
              <option value="">No category</option>
              {options.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="field-row">
            <Field label="Amount" name="amount" inputMode="decimal" autoComplete="off" defaultValue={item?.amount ?? ''} error={errors.amount} />
            <CurrencySelect value={item?.currency ?? currency} />
          </div>
          <div className="field-row">
            <Select label="Repeats" name="billing_period" defaultValue={item?.billing_period ?? 'monthly'}>
              {Object.entries(BILLING).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </Select>
            <Field label="Next due on" name="next_due_on" type="date" defaultValue={item?.next_due_on ?? today} error={errors.next_due_on} />
          </div>
          <PaymentMethodSelect value={item ? item.payment_method : null} />
        </>
      )}
    </Form>
  )
}
