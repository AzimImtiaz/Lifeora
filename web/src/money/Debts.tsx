import { HandCoins, Plus } from 'lucide-react'
import { useCallback } from 'react'
import { Field, Form, Select, TextArea } from '../components/form'
import { ConfirmButton, ModalButton } from '../components/Modal'
import { FoldCard, RowActions } from '../components/Phone'
import { RemoteView } from '../components/RemoteView'
import { SubTabs } from '../components/Tabs'
import { Card, EmptyState, Figures, Meter } from '../components/ui'
import { MONEY_ERROR, formatTotals, money, sum, type PaymentMethod } from '../lib/amounts'
import { formatDate, formatMoney } from '../lib/format'
import { attempt, useRemote } from '../lib/useRemote'
import { useToday } from '../lib/useToday'
import type { Debt, DebtInput } from './api'
import { CurrencySelect, PlaceChips } from './forms'
import { BILLS_AND_DEBTS, useMoney } from './MoneyLayout'
import { withPayments, type OpenDebt } from './shared'

const SHOWN = 5
const DIRECTIONS: Record<Debt['direction'], string> = { i_owe: 'I owe', owed_to_me: 'Owed to me' }

export function Debts() {
  const { api } = useMoney()
  const today = useToday()
  const remote = useRemote(
    useCallback(async () => {
      const [debts, payments, settings] = await Promise.all([api.debts(), api.debtPayments(), api.settings()])
      return { debts: withPayments(debts, payments), currency: settings.currency }
    }, [api]),
  )
  return (
    <RemoteView remote={remote}>
      {({ debts, currency }) => {
        const open = debts.filter((debt) => debt.left > 0)
        const settled = debts.filter((debt) => debt.left <= 0)
        const overdue = open.filter((debt) => debt.due_on && debt.due_on < today).length
        const total = (direction: Debt['direction']) => formatTotals(open.filter((debt) => debt.direction === direction).map((debt) => ({ currency: debt.currency, amount: debt.left })), currency)
        return (
          <div className="stack">
            <div className="toolbar">
              <SubTabs label="Bills and debts" tabs={BILLS_AND_DEBTS} />
              <ModalButton
                className="button primary push"
                title="Add debt"
                label={
                  <>
                    <Plus aria-hidden="true" />
                    Add debt
                  </>
                }
              >
                {(close) => (
                  <DebtForm
                    currency={currency}
                    today={today}
                    onSave={async (input) => {
                      await api.addDebt(input)
                      close()
                      remote.reload()
                    }}
                  />
                )}
              </ModalButton>
            </div>
            {open.length > 0 && (
              <Card title="Still open">
                <Figures figures={[['I owe', total('i_owe')], ['Owed to me', total('owed_to_me')], ...(overdue ? [['Overdue', overdue] as [string, number]] : [])]} />
              </Card>
            )}
            {open.length ? (
              <div className="columns">
                {open.map((debt) => (
                  <DebtCard key={debt.id} debt={debt} onChange={remote.reload} />
                ))}
              </div>
            ) : (
              <EmptyState icon={HandCoins} title="No open debts">
                Add money you borrowed or lent, then record each payment.
              </EmptyState>
            )}
            {settled.length > 0 && (
              <FoldCard title="Settled" hint={String(settled.length)}>
                <div className="columns">
                  {settled.map((debt) => (
                    <DebtCard key={debt.id} debt={debt} onChange={remote.reload} />
                  ))}
                </div>
              </FoldCard>
            )}
            <p className="muted">What you lend, borrow or pay back changes the money you have, but not your income or expenses. Do not add it as an entry too.</p>
          </div>
        )
      }}
    </RemoteView>
  )
}

function DebtCard({ debt, onChange }: { debt: OpenDebt; onChange: () => void }) {
  const { api } = useMoney()
  const today = useToday()
  const done = async (work: Promise<unknown>, close?: () => void) => {
    await work
    close?.()
    onChange()
  }
  const show = (amount: number) => formatMoney(amount, debt.currency)
  const paid = sum([debt.amount, -debt.left])
  const late = debt.left > 0 && debt.due_on !== null && debt.due_on < today
  return (
    <Card
      title={debt.person}
      aside={
        <RowActions name={debt.person}>
          <ModalButton className="small-button" label="Edit" ariaLabel={`Edit debt: ${debt.person}`} title="Edit debt">
            {(close) => <DebtForm debt={debt} paid={paid} currency={debt.currency} today={today} onSave={(input) => done(api.updateDebt(debt.id, input), close)} />}
          </ModalButton>
          <ConfirmButton className="small-button" label="Delete" ariaLabel={`Delete debt: ${debt.person}`} title="Delete debt" message={`The debt with ${debt.person} and its payments will be deleted. This cannot be undone.`} onConfirm={() => done(api.removeDebt(debt.id))} />
        </RowActions>
      }
    >
      <p className={late ? 'status-text late card-line' : 'status-text card-line'}>
        {[DIRECTIONS[debt.direction], debt.left > 0 && debt.due_on && `${late ? 'was due' : 'due'} ${formatDate(debt.due_on)}`].filter(Boolean).join(', ')}
      </p>
      <Meter label={debt.left > 0 ? `${show(debt.left)} left` : 'Settled'} value={`${show(paid)} of ${show(debt.amount)} paid`} percent={Math.min(100, Math.floor((paid / debt.amount) * 100))} />
      {debt.notes && <p className="muted spaced">{debt.notes}</p>}
      {debt.left > 0 && (
        <div className="actions spaced">
          <ModalButton label="Record payment" ariaLabel={`Record payment: ${debt.person}`} title={`Payment: ${debt.person}`}>
            {(close) => (
              <Form
                submitLabel="Save payment"
                validate={(v) => {
                  const amount = money(v.amount)
                  return { amount: !amount ? MONEY_ERROR : amount > debt.left ? `Only ${show(debt.left)} is left.` : undefined, paid_on: v.paid_on ? undefined : 'Choose the date.' }
                }}
                onSubmit={(v) => attempt(() => done(api.addDebtPayment({ debt_id: debt.id, amount: money(v.amount) ?? 0, paid_on: v.paid_on ?? '', payment_method: (v.payment_method || 'cash') as PaymentMethod }), close))}
              >
                {(errors) => (
                  <>
                    <div className="field-row">
                      <Field label={`Amount in ${debt.currency}`} name="amount" inputMode="decimal" autoComplete="off" defaultValue={debt.left} error={errors.amount} />
                      <Field label="Date" name="paid_on" type="date" defaultValue={today} error={errors.paid_on} />
                    </div>
                    <PlaceChips label={debt.direction === 'i_owe' ? 'Paid from' : 'Received in'} name="payment_method" value="cash" />
                  </>
                )}
              </Form>
            )}
          </ModalButton>
        </div>
      )}
      <details className="history">
        <summary>{debt.payments.length ? `Payments, ${debt.payments.length}` : 'Details'}</summary>
        <p className="muted">{`Since ${formatDate(debt.started_on)}`}</p>
        {debt.payments.length > 0 && (
          <ul className="records">
            {debt.payments.slice(0, SHOWN).map((payment) => (
              <li key={payment.id}>
                <div>
                  <strong>{show(payment.amount)}</strong>
                  <span>{formatDate(payment.paid_on)}</span>
                </div>
                <ConfirmButton className="small-button" label="Delete" ariaLabel={`Delete payment: ${show(payment.amount)}, ${formatDate(payment.paid_on)}`} title="Delete payment" message={`The payment of ${show(payment.amount)} will be deleted.`} onConfirm={() => done(api.removeDebtPayment(payment.id))} />
              </li>
            ))}
          </ul>
        )}
        {debt.payments.length > SHOWN && <p className="muted">{`Showing the latest ${SHOWN} of ${debt.payments.length}.`}</p>}
      </details>
    </Card>
  )
}

function DebtForm({ debt, paid = 0, currency, today, onSave }: { debt?: Debt; paid?: number; currency: string; today: string; onSave: (input: DebtInput) => Promise<void> }) {
  return (
    <Form
      submitLabel="Save debt"
      validate={(v) => {
        const amount = money(v.amount)
        return {
          person: v.person?.trim() ? undefined : 'Enter a name.',
          amount: !amount ? MONEY_ERROR : amount < paid ? `${formatMoney(paid, currency)} is already paid.` : undefined,
          started_on: v.started_on ? undefined : 'Choose the date.',
          due_on: v.due_on && v.started_on && v.due_on < v.started_on ? 'This is before the start.' : undefined,
        }
      }}
      onSubmit={(v) =>
        attempt(() => onSave({ person: v.person?.trim() ?? '', direction: v.direction as Debt['direction'], amount: money(v.amount) ?? 0, currency: v.currency ?? currency, started_on: v.started_on ?? '', due_on: v.due_on || null, notes: v.notes?.trim() ?? '', payment_method: (v.payment_method || 'cash') as PaymentMethod }))
      }
    >
      {(errors) => (
        <>
          <div className="field-row">
            <Field label="Person or company" name="person" maxLength={200} defaultValue={debt?.person} error={errors.person} />
            <Select label="Direction" name="direction" defaultValue={debt?.direction ?? 'i_owe'}>
              {Object.entries(DIRECTIONS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </Select>
          </div>
          <div className="field-row">
            <Field label="Amount" name="amount" inputMode="decimal" autoComplete="off" defaultValue={debt?.amount ?? ''} error={errors.amount} />
            {paid > 0 ? <Field label="Currency" name="currency" readOnly defaultValue={currency} hint="Fixed once there are payments." /> : <CurrencySelect value={debt?.currency ?? currency} />}
          </div>
          <div className="field-row">
            <Field label="Since" name="started_on" type="date" defaultValue={debt?.started_on ?? today} error={errors.started_on} />
            <Field label="Due on (optional)" name="due_on" type="date" defaultValue={debt?.due_on ?? ''} error={errors.due_on} />
          </div>
          <PlaceChips label="Money moved in or out of" name="payment_method" value={debt?.payment_method ?? 'cash'} />
          <TextArea label="Notes (optional)" name="notes" maxLength={2000} defaultValue={debt?.notes} />
        </>
      )}
    </Form>
  )
}
