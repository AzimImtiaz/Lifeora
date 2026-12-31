import { Plus, Tags } from 'lucide-react'
import { useCallback, useState } from 'react'
import { RowActions } from '../components/Phone'
import { ConfirmButton, ModalButton } from '../components/Modal'
import { RemoteView } from '../components/RemoteView'
import { BackLink, Card, EmptyState } from '../components/ui'
import { useRemote, userMessage } from '../lib/useRemote'
import type { Category, EntryType } from './api'
import { CategoryForm } from './forms'
import { useMoney } from './MoneyLayout'

/** Offered once, on request, to people who do not want to type their own list. */
const COMMON: Pick<Category, 'name' | 'type'>[] = [
  ...['Food', 'Transport', 'Rent', 'Bills', 'Education', 'Health', 'Shopping', 'Entertainment'].map((name) => ({ name, type: 'expense' as const })),
  ...['Salary', 'Business', 'Gifts'].map((name) => ({ name, type: 'income' as const })),
]
const GROUPS: [EntryType, string][] = [
  ['expense', 'Expense categories'],
  ['income', 'Income categories'],
]

export function Categories() {
  const { api } = useMoney()
  const remote = useRemote(useCallback(() => api.categories(), [api]))
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string>()
  const done = async (work: Promise<void>, close?: () => void) => {
    await work
    close?.()
    remote.reload()
  }
  const addCommon = async () => {
    setBusy(true)
    setFailure(undefined)
    try {
      await done(api.addCategories(COMMON))
    } catch (error) {
      setFailure(userMessage(error))
    } finally {
      setBusy(false)
    }
  }
  return (
    <RemoteView remote={remote}>
      {(categories) => (
        <div className="stack">
          <BackLink to="/money/transactions">Entries</BackLink>
          <div className="toolbar">
            {!categories.length && (
              <button className="button" type="button" onClick={addCommon} disabled={busy}>
                Add common categories
              </button>
            )}
            <ModalButton
              className="button primary push"
              title="Add category"
              label={
                <>
                  <Plus aria-hidden="true" />
                  Add category
                </>
              }
            >
              {(close) => <CategoryForm onSave={(input) => done(api.addCategories([input]), close)} />}
            </ModalButton>
          </div>
          {failure && (
            <p className="error" role="alert">
              {failure}
            </p>
          )}
          {categories.length ? (
            <div className="columns">
              {GROUPS.map(([type, title]) => (
                <Card key={type} title={title}>
                  <CategoryList categories={categories.filter((category) => category.type === type)} done={done} />
                </Card>
              ))}
            </div>
          ) : (
            <EmptyState icon={Tags} title="No categories yet">
              Add your own, or start with a common set you can rename and delete.
            </EmptyState>
          )}
        </div>
      )}
    </RemoteView>
  )
}

function CategoryList({ categories, done }: { categories: Category[]; done: (work: Promise<void>, close?: () => void) => Promise<void> }) {
  const { api } = useMoney()
  if (!categories.length) return <p className="muted">None yet.</p>
  return (
    <ul className="records">
      {categories.map((category) => (
        <li key={category.id}>
          <div>
            <strong>{category.name}</strong>
            {category.archived && <span>Archived, not offered for new entries</span>}
          </div>
          <RowActions name={category.name}>
            <ModalButton className="small-button" label="Rename" ariaLabel={`Rename: ${category.name}`} title="Rename category">
              {(close) => <CategoryForm category={category} onSave={({ name }) => done(api.updateCategory(category.id, { name }), close)} />}
            </ModalButton>
            <ConfirmButton
              className="small-button"
              label={category.archived ? 'Restore' : 'Archive'}
              ariaLabel={`${category.archived ? 'Restore' : 'Archive'}: ${category.name}`}
              title={category.archived ? 'Restore category' : 'Archive category'}
              message={category.archived ? `${category.name} will be offered for new entries again.` : `${category.name} will no longer be offered for new entries. Existing entries keep it.`}
              onConfirm={() => done(api.updateCategory(category.id, { archived: !category.archived }))}
            />
            <ConfirmButton
              className="small-button"
              label="Delete"
              ariaLabel={`Delete: ${category.name}`}
              title="Delete category"
              message={`${category.name} and its budgets will be deleted. Entries that use it are kept without a category. To keep it on them, archive it instead.`}
              onConfirm={() => done(api.removeCategory(category.id))}
            />
          </RowActions>
        </li>
      ))}
    </ul>
  )
}
