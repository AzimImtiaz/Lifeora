import { ArrowLeftRight } from 'lucide-react'
import { Field, Form } from '../components/form'
import { ModalButton } from '../components/Modal'
import { MONEY_ERROR, money, type PaymentMethod } from '../lib/amounts'
import { attempt } from '../lib/useRemote'
import { PlaceChips } from './forms'
import { useMoney } from './MoneyLayout'

/** Moves money between cash, bank and mobile banking. The total stays the same. */
export function MoveButton({ currency, today, onChange }: { currency: string; today: string; onChange: () => void }) {
  const { api } = useMoney()
  return (
    <ModalButton
      title="Move money"
      label={
        <>
          <ArrowLeftRight aria-hidden="true" />
          Move money
        </>
      }
    >
      {(close) => (
        <Form
          submitLabel="Save"
          validate={(v) => ({
            amount: money(v.amount) ? undefined : MONEY_ERROR,
            to_place: v.from_place === v.to_place ? 'Choose two different places.' : undefined,
            moved_on: v.moved_on ? undefined : 'Choose the date.',
          })}
          onSubmit={(v) =>
            attempt(async () => {
              await api.addTransfer({ amount: money(v.amount) ?? 0, currency, moved_on: v.moved_on ?? '', from_place: v.from_place as PaymentMethod, to_place: v.to_place as PaymentMethod })
              close()
              onChange()
            })
          }
        >
          {(errors) => (
            <>
              <p className="muted">For example cash you put in the bank. This is not an expense.</p>
              <div className="big-amount">
                <Field label={`Amount in ${currency}`} name="amount" inputMode="decimal" autoComplete="off" error={errors.amount} />
              </div>
              <PlaceChips label="From" name="from_place" value="bank" />
              <PlaceChips label="To" name="to_place" value="cash" />
              {errors.to_place && (
                <p className="error" role="alert">
                  {errors.to_place}
                </p>
              )}
              <Field label="Date" name="moved_on" type="date" defaultValue={today} error={errors.moved_on} />
            </>
          )}
        </Form>
      )}
    </ModalButton>
  )
}
