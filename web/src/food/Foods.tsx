import { Star, Utensils } from 'lucide-react'
import { useState } from 'react'
import { Filters, RowActions } from '../components/Phone'
import { ConfirmButton, ModalButton } from '../components/Modal'
import { Card, EmptyState, Failure } from '../components/ui'
import { useAction } from '../lib/useAction'
import { useFood } from './FoodLayout'
import { PortionText, plusLabel } from './food-ui'
import { FoodForm } from './forms'
import { count } from './shared'

const PAGE = 50
const NONE = { search: '', category: '', show: '' }

export function Foods() {
  const { api, data, refresh } = useFood()
  const [filters, setFilters] = useState(NONE)
  const [limit, setLimit] = useState(PAGE)
  const { busy, failure, run } = useAction()
  const search = filters.search.trim().toLowerCase()
  const found = data.foods.filter(
    (food) => `${food.name} ${food.notes}`.toLowerCase().includes(search) && (!filters.category || food.category === filters.category) && (!filters.show || (filters.show === 'favorites' ? food.favorite : food.estimated)),
  )
  const categories = [...new Set(data.foods.flatMap((food) => food.category ?? []))].sort()
  const set = (name: keyof typeof NONE) => (event: { target: { value: string } }) => setFilters({ ...filters, [name]: event.target.value })
  return (
    <div className="stack">
      <div className="toolbar">
        <Filters inUse={Object.values(filters)}>
          <label>
            Search
            <input type="search" value={filters.search} onChange={set('search')} placeholder="Name or notes" />
          </label>
          <label>
            Category
            <select value={filters.category} onChange={set('category')}>
              <option value="">All</option>
              {categories.map((category) => (
                <option key={category}>{category}</option>
              ))}
            </select>
          </label>
          <label>
            Show
            <select value={filters.show} onChange={set('show')}>
              <option value="">All foods</option>
              <option value="favorites">Favorites</option>
              <option value="estimates">Estimates</option>
            </select>
          </label>
        </Filters>
        <div className="push">
          <ModalButton className="button primary" label={plusLabel('Add a food')} title="Add a food">
            {(close) => (
              <FoodForm
                onSave={async (input) => {
                  await api.addFood(input)
                  close()
                  refresh()
                }}
              />
            )}
          </ModalButton>
        </div>
      </div>
      <Failure>{failure}</Failure>
      {found.length ? (
        <Card title="Saved foods" aside={<span className="muted">{count(found.length, 'food')}</span>}>
          <ul className="records">
            {found.slice(0, limit).map((food) => (
              <li key={food.id}>
                <PortionText row={{ ...food, food_id: food.id, meal_type: null, quantity: 1 }} before={food.category ?? ''} />
                <RowActions name={food.name}>
                  <button
                    className={food.favorite ? 'icon-button star on' : 'icon-button star'}
                    type="button"
                    disabled={busy}
                    aria-pressed={food.favorite}
                    aria-label={`Favorite: ${food.name}`}
                    onClick={() =>
                      run(async () => {
                        await api.updateFood(food.id, { favorite: !food.favorite })
                        refresh()
                      })
                    }
                  >
                    <Star aria-hidden="true" />
                  </button>
                  <ModalButton className="small-button" label="Edit" ariaLabel={`Edit ${food.name}`} title="Edit food">
                    {(close) => (
                      <FoodForm
                        food={food}
                        onSave={async (input) => {
                          await api.updateFood(food.id, input)
                          close()
                          refresh()
                        }}
                      />
                    )}
                  </ModalButton>
                  <ConfirmButton
                    className="small-button"
                    label="Delete"
                    ariaLabel={`Delete ${food.name}`}
                    title="Delete food"
                    message={`${food.name} will be removed from your foods. Diary entries and plans that used it stay.`}
                    onConfirm={async () => {
                      await api.removeFood(food.id)
                      refresh()
                    }}
                  />
                </RowActions>
              </li>
            ))}
          </ul>
          {found.length > limit && (
            <button className="button" type="button" onClick={() => setLimit(limit + PAGE)}>
              Show more
            </button>
          )}
        </Card>
      ) : (
        <EmptyState icon={Utensils} title={data.foods.length ? 'No matching foods' : 'No saved foods yet'}>
          {data.foods.length ? 'Change the filters.' : 'Save foods and meals you eat often, with the values from their label.'}
        </EmptyState>
      )}
    </div>
  )
}
