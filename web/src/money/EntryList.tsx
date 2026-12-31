import { Plus } from 'lucide-react'
import { Link } from 'react-router'
import { DayGroups } from '../components/DayGroups'
import { RowActions } from '../components/Phone'
import { ConfirmButton, ModalButton } from '../components/Modal'
import { formatTotals, PAYMENT_METHODS } from '../lib/amounts'
import { formatDate, formatMoney } from '../lib/format'
import { useToday } from '../lib/useToday'
import type { Category, Entry, EntryType } from './api'
import { EntryForm } from './forms'
import { useMoney } from './MoneyLayout'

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

export function EntryList({ entries, more, categories, onChange }: { entries: Entry[]; more?: boolean; categories: Category[]; onChange: () => void }) {
  const total = (items: Entry[], type: EntryType, word: string) => {
    const own = items.filter((entry) => entry.type === type)
    return own.length ? [`${formatTotals(own)} ${word}`] : []
  }
  return (
    <DayGroups items={entries} more={more} dayOf={(entry) => entry.occurred_on} totalOf={(items) => [...total(items, 'expense', 'spent'), ...total(items, 'income', 'received')].join(', ')}>
      {(entry) => <EntryRow key={entry.id} entry={entry} categories={categories} onChange={onChange} />}
    </DayGroups>
  )
}

function EntryRow({ entry, categories, onChange }: { entry: Entry; categories: Category[]; onChange: () => void }) {
  const { api } = useMoney()
  const today = useToday()
  const title = entry.notes || entry.category_name || (entry.type === 'income' ? 'Income' : 'Expense')
  const amount = formatMoney(entry.amount, entry.currency)
  const date = formatDate(entry.occurred_on)
  const detail = [entry.notes ? (entry.category_name ?? 'No category') : null, entry.payment_method && PAYMENT_METHODS[entry.payment_method]]
  const name = `${title}, ${amount}, ${date}`
  return (
    <li>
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
}
