import { useState, type ReactNode } from 'react'
import { Field, Form } from '../components/form'
import { ModalButton } from '../components/Modal'
import { sum } from '../lib/amounts'
import { formatMoney } from '../lib/format'
import { attempt } from '../lib/useRemote'
import type { CountInput } from './api'
import { useMoney } from './MoneyLayout'

/** Nothing at all is an answer here, so zero is allowed. */
const counted = (value: string | undefined) => (/^\d{1,12}(\.\d{1,2})?$/.test(value?.trim() ?? '') ? Number(value) : undefined)

/** What the difference between counted and expected money means, in words. */
export function differenceOf(amount: number, currency: string) {
  if (amount === 0) return 'Exactly right'
  return amount < 0 ? `${formatMoney(-amount, currency)} missing` : `${formatMoney(amount, currency)} more than expected`
}

/** Asks how much money there is. `expected` is what follows from the entries; without it this is the first count. */
export function CountButton({ label, className, expected, currency, today, onChange }: { label: ReactNode; className?: string; expected: number | null; currency: string; today: string; onChange: () => void }) {
  const { api } = useMoney()
  return (
    <ModalButton label={label} className={className} title={expected === null ? 'Money you have' : 'Count my money'}>
      {(close) => (
        <CountForm
          expected={expected}
          currency={currency}
          today={today}
          onSave={async (input) => {
            await api.addCount(input)
            close()
            onChange()
          }}
        />
      )}
    </ModalButton>
  )
}

function CountForm({ expected, currency, today, onSave }: { expected: number | null; currency: string; today: string; onSave: (input: CountInput) => Promise<void> }) {
  const [typed, setTyped] = useState('')
  const [day, setDay] = useState(today)
  const amount = counted(typed)
  return (
    <Form
      submitLabel="Save"
      validate={(v) => ({
        amount: counted(v.amount) === undefined ? 'Enter an amount, with at most 2 decimals.' : undefined,
        counted_on: !v.counted_on ? 'Choose the date.' : v.counted_on > today ? 'This day has not come yet.' : undefined,
      })}
      onSubmit={(v) => attempt(() => onSave({ amount: counted(v.amount) ?? 0, currency, counted_on: v.counted_on ?? '' }))}
    >
      {(errors) => (
        <>
          <p className="muted">Add up cash, bank and mobile banking.</p>
          <div className="big-amount">
            <Field label={`Amount in ${currency}`} name="amount" inputMode="decimal" autoComplete="off" value={typed} onChange={(event) => setTyped(event.target.value)} error={errors.amount} />
          </div>
          {expected !== null && day === today && (
            <p role="status">{amount === undefined ? `By your entries it should be ${formatMoney(expected, currency)}.` : `${differenceOf(sum([amount, -expected]), currency)}.`}</p>
          )}
          <details className="history" open={Boolean(errors.counted_on) || undefined}>
            <summary>Date</summary>
            <Field label="Counted on" name="counted_on" type="date" max={today} value={day} onChange={(event) => setDay(event.target.value)} error={errors.counted_on} />
          </details>
        </>
      )}
    </Form>
  )
}
