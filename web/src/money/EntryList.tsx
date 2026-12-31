import { Plus } from 'lucide-react'
import { Link } from 'react-router'
import { RowActions } from '../components/Phone'
import { ConfirmButton, ModalButton } from '../components/Modal'
import { PAYMENT_METHODS } from '../lib/amounts'
import { formatDate, formatMoney } from '../lib/format'
import { useToday } from '../lib/useToday'
import type { Category, Entry } from './api'
import { EntryForm } from './forms'
import { useMoney } from './MoneyLayout'

export function AddEntryButton({ categories, currency, startOpen, onChange }: { categories: Category[]; currency: string; startOpen?: boolean; onChange: () => void }) {
  const { api, refreshAlerts } = useMoney()
  const today = useToday()
  return (
    <ModalButton
      className="button primary push"
      startOpen={startOpen}
      title="Add entry"
      label={
        <>
          <Plus aria-hidden="true" />
          Add entry
        </>
      }
    >
      {(close) => (
        <EntryForm
          categories={categories}
          currency={currency}
          today={today}
          onSave={async (input) => {
            await api.addEntry(input)
            close()
            refreshAlerts()
            onChange()
          }}
        />
      )}
    </ModalButton>
  )
}

export function EntryList({ entries, categories, onChange }: { entries: Entry[]; categories: Category[]; onChange: () => void }) {
  const { api, refreshAlerts } = useMoney()
  const today = useToday()
  const changed = () => {
    refreshAlerts()
    onChange()
  }
  return (
    <ul className="records">
      {entries.map((entry) => {
        const title = entry.notes || entry.category_name || (entry.type === 'income' ? 'Income' : 'Expense')
        const amount = formatMoney(entry.amount, entry.currency)
        const date = formatDate(entry.occurred_on)
        const detail = [date, entry.notes ? (entry.category_name ?? 'No category') : null, entry.payment_method && PAYMENT_METHODS[entry.payment_method]]
        const name = `${title}, ${amount}, ${date}`
        return (
          <li key={entry.id}>
            <div>
              <strong>{title}</strong>
              <span>{detail.filter(Boolean).join(' · ')}</span>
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
                        changed()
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
                    changed()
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
