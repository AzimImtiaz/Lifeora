import { useState, type ReactNode } from 'react'
import { Field, Form } from '../components/form'
import { ModalButton } from '../components/Modal'
import { PAYMENT_METHODS, PLACES, sum, type PaymentMethod } from '../lib/amounts'
import { formatMoney } from '../lib/format'
import { attempt } from '../lib/useRemote'
import type { CountInput, Places } from './api'
import { useMoney } from './MoneyLayout'

/** Nothing at all is an answer here, so zero is allowed. */
const counted = (value: string | undefined) => (/^\d{1,12}(\.\d{1,2})?$/.test(value?.trim() ?? '') ? Number(value) : undefined)

/** What the difference between counted and expected money means, in words. */
export function differenceOf(amount: number, currency: string) {
  if (amount === 0) return 'Exactly right'
  return amount < 0 ? `${formatMoney(-amount, currency)} missing` : `${formatMoney(amount, currency)} more than expected`
}

/** Asks how much there is in each place. `expected` is what follows from the entries; without it this is the first count. */
export function CountButton({ label, className, expected, places, currency, today, onChange }: { label: ReactNode; className?: string; expected: number | null; places?: Places; currency: string; today: string; onChange: () => void }) {
  const { api } = useMoney()
  return (
    <ModalButton label={label} className={className} title={expected === null ? 'Total savings' : 'Count my money'}>
      {(close) => (
        <CountForm
          expected={expected}
          places={places}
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

function CountForm({ expected, places, currency, today, onSave }: { expected: number | null; places?: Places; currency: string; today: string; onSave: (input: CountInput) => Promise<void> }) {
  // What should be there is filled in, so only what is different has to be typed.
  const [typed, setTyped] = useState(() => Object.fromEntries(PLACES.map((place) => [place, places && places[place] > 0 ? String(places[place]) : ''])) as Record<PaymentMethod, string>)
  const [day, setDay] = useState(today)
  // An empty line is nothing there.
  const amountIn = (place: PaymentMethod) => counted(typed[place].trim() || '0')
  const total = sum(PLACES.map((place) => amountIn(place) ?? 0))
  const wrong = (value: string | undefined) => (counted(value?.trim() || '0') === undefined ? 'Enter an amount, with at most 2 decimals.' : undefined)
  const hintOf = (place: PaymentMethod) => {
    const amount = amountIn(place)
    if (!places || day !== today || amount === undefined || amount === places[place]) return undefined
    return `${differenceOf(sum([amount, -places[place]]), currency)}. By your entries ${formatMoney(places[place], currency)}.`
  }
  return (
    <Form
      submitLabel="Save"
      validate={(v) => ({
        ...Object.fromEntries(PLACES.map((place) => [place, wrong(v[place])])),
        ...(PLACES.some((place) => v[place]?.trim()) ? {} : { cash: 'Enter at least one amount.' }),
        counted_on: !v.counted_on ? 'Choose the date.' : v.counted_on > today ? 'This day has not come yet.' : undefined,
      })}
      onSubmit={(v) => {
        const [cash = 0, bank = 0, mobile_banking = 0] = PLACES.map((place) => counted(v[place]?.trim() || '0') ?? 0)
        return attempt(() => onSave({ amount: sum([cash, bank, mobile_banking]), cash, bank, mobile_banking, currency, counted_on: v.counted_on ?? '' }))
      }}
    >
      {(errors) => (
        <>
          <p className="muted">{places ? 'Change only what is different from what you really have.' : 'Enter what you really have in each place.'}</p>
          {PLACES.map((place) => (
            <Field key={place} label={PAYMENT_METHODS[place]} name={place} inputMode="decimal" autoComplete="off" value={typed[place]} onChange={(event) => setTyped({ ...typed, [place]: event.target.value })} hint={hintOf(place)} error={errors[place]} />
          ))}
          <p role="status">
            {`Total ${formatMoney(total, currency)}`}
            {expected !== null && day === today && `: ${differenceOf(sum([total, -expected]), currency)}`}
          </p>
          <details className="history" open={Boolean(errors.counted_on) || undefined}>
            <summary>Date</summary>
            <Field label="Counted on" name="counted_on" type="date" max={today} value={day} onChange={(event) => setDay(event.target.value)} error={errors.counted_on} />
          </details>
        </>
      )}
    </Form>
  )
}
