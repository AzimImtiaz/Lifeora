import { Plus } from 'lucide-react'
import { Link } from 'react-router'
import { RowActions } from '../components/Phone'
import { ConfirmButton, ModalButton } from '../components/Modal'
import { formatTotals, PAYMENT_METHODS } from '../lib/amounts'
import { formatDate, formatMoney } from '../lib/format'
import { useToday } from '../lib/useToday'
import type { Category, Entry, EntryType } from './api'
import { EntryForm } from './forms'
import { useMoney } from './MoneyLayout'
import { byDay, dayTitle } from './shared'

/** With `type` the kind is decided by the button, and the form does not ask for it. */
export function AddEntryButton({ type, categories, currency, startOpen, onChange }: { type?: EntryType; categories: Category[]; currency: string; startOpen?: boolean; onChange: () => void }) {
  const { api } = useMoney()
  const today = useToday()
  const title = `Add ${type ?? 'entry'}`
  return (
    <ModalButton
      className={type === 'income' ? 'button' : `button primary ${type ? '' : 'push'}`}
      startOpen={startOpen}
      title={title}
      label={
        <>
          <Plus aria-hidden="true" />
          {title}
        </>
      }
    >
      {(close) => (
        <EntryForm
          type={type}
          categories={categories}
          currency={currency}
          today={today}
          onSave={async (input) => {
            await api.addEntry(input)
            close()
            onChange()
          }}
        />
      )}
    </ModalButton>
  )
}

/** Entries under their day, newest first. With `more` the last day may go on below, so it gets no total; neither does a single entry. */
export function EntryList({ entries, more = false, categories, onChange }: { entries: Entry[]; more?: boolean; categories: Category[]; onChange: () => void }) {
  const today = useToday()
  const days = byDay(entries)
  return days.map(([day, items], index) => {
    const total = (type: EntryType) => items.filter((entry) => entry.type === type)
    const [spent, received] = [total('expense'), total('income')]
    const text = [spent.length && `${formatTotals(spent)} spent`, received.length && `${formatTotals(received)} received`].filter(Boolean).join(', ')
    const title = dayTitle(day, today)
    return (
      <section key={day} className="day-group" aria-label={title}>
        <h3>
          <time dateTime={day}>{title}</time>
          {items.length > 1 && !(more && index === days.length - 1) && <span className="muted">{text}</span>}
        </h3>
        <EntryRows entries={items} categories={categories} onChange={onChange} />
      </section>
    )
  })
}

function EntryRows({ entries, categories, onChange }: { entries: Entry[]; categories: Category[]; onChange: () => void }) {
  const { api } = useMoney()
  const today = useToday()
  return (
    <ul className="records">
      {entries.map((entry) => {
        const title = entry.notes || entry.category_name || (entry.type === 'income' ? 'Income' : 'Expense')
        const amount = formatMoney(entry.amount, entry.currency)
        const date = formatDate(entry.occurred_on)
        const detail = [entry.notes ? (entry.category_name ?? 'No category') : null, entry.payment_method && PAYMENT_METHODS[entry.payment_method]]
        const name = `${title}, ${amount}, ${date}`
        return (
          <li key={entry.id}>
            <div>
              <strong>{title}</strong>
              {detail.some(Boolean) && <span>{detail.filter(Boolean).join(' · ')}</span>}
            </div>
            <span className={entry.type === 'income' ? 'amount income' : 'amount'}>
              <span className="sr-only">{entry.type === 'income' ? 'Income' : 'Expense'} </span>
              {entry.type === 'income' ? '+' : '-'}
              {amount}
            </span>
            {entry.tuition_payment_id ? (
              <Link className="small-link" to="/tuition/fees">
                From Tuition
              </Link>
            ) : (
              <RowActions name={name}>
                <ModalButton className="small-button" label="Edit" ariaLabel={`Edit: ${name}`} title="Edit entry">
                  {(close) => (
                    <EntryForm
                      entry={entry}
                      categories={categories}
                      currency={entry.currency}
                      today={today}
                      onSave={async (input) => {
                        await api.updateEntry(entry.id, input)
                        close()
                        onChange()
                      }}
                    />
                  )}
                </ModalButton>
                <ConfirmButton
                  className="small-button"
                  label="Delete"
                  ariaLabel={`Delete: ${name}`}
                  title="Delete entry"
                  message={`“${title}” of ${amount} on ${date} will be deleted. This cannot be undone.`}
                  onConfirm={async () => {
                    await api.removeEntry(entry.id)
                    onChange()
                  }}
                />
              </RowActions>
            )}
          </li>
        )
      })}
    </ul>
  )
}
