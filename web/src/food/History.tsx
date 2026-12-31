import { Download, Utensils } from 'lucide-react'
import { useCallback, useState } from 'react'
import { Filters } from '../components/Phone'
import { RemoteView } from '../components/RemoteView'
import { Card, EmptyState } from '../components/ui'
import { downloadFile, toCsv } from '../lib/csv'
import { addDays, formatDate } from '../lib/format'
import { useRemote } from '../lib/useRemote'
import { useToday } from '../lib/useToday'
import { EntryRow } from './Diary'
import { useFood } from './FoodLayout'
import { MEALS, NUTRIENTS, NUTRIENT_KEYS, count, mealName } from './shared'

const PAGE = 30

export function FoodHistory() {
  const { api } = useFood()
  const today = useToday()
  const [from, setFrom] = useState(() => addDays(today, -89))
  const [to, setTo] = useState(today)
  const [search, setSearch] = useState('')
  const [meal, setMeal] = useState('')
  const [limit, setLimit] = useState(PAGE)
  // An empty date means no limit on that side.
  const remote = useRemote(useCallback(() => api.entries(from || '0001-01-01', to || '9999-12-31'), [api, from, to]))
  return (
    <div className="stack">
      <div className="toolbar">
        <Filters inUse={[search, meal, from !== addDays(today, -89) && 'from', to !== today && 'to']}>
          <label>
            Search
            <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Food or notes" />
          </label>
          <label>
            Meal
            <select value={meal} onChange={(event) => setMeal(event.target.value)}>
              <option value="">All</option>
              {Object.entries(MEALS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            From
            <input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
          </label>
          <label>
            To
            <input type="date" value={to} onChange={(event) => setTo(event.target.value)} />
          </label>
        </Filters>
      </div>
      <RemoteView remote={remote}>
        {(entries) => {
          const found = entries.filter((row) => `${row.name ?? ''} ${row.notes}`.toLowerCase().includes(search.trim().toLowerCase()) && (!meal || row.meal_type === meal))
          return found.length ? (
            <Card
              title="Diary entries"
              aside={
                <div className="actions">
                  <span className="muted">{count(found.length, 'entry', 'entries')}</span>
                  <button
                    className="small-button"
                    type="button"
                    onClick={() =>
                      downloadFile(
                        `lifeora-food-${today}.csv`,
                        toCsv([
                          ['Date', 'Time', 'Meal', 'Food', 'Serving size', 'Quantity', ...NUTRIENT_KEYS.map((key) => `${NUTRIENTS[key].label} ${NUTRIENTS[key].unit}`), 'Estimate', 'Notes'],
                          ...found.map((row) => [row.eaten_on, row.eaten_at?.slice(0, 5) ?? '', row.meal_type ? mealName(row.meal_type) : '', row.name ?? '', row.serving ?? '', row.quantity, ...NUTRIENT_KEYS.map((key) => row[key] ?? ''), row.estimated ? 'Yes' : 'No', row.notes]),
                        ]),
                        'text/csv',
                      )
                    }
                  >
                    <Download aria-hidden="true" />
                    Export CSV
                  </button>
                </div>
              }
            >
              <ul className="records">
                {found.slice(0, limit).map((row) => (
                  <EntryRow key={row.id} entry={row} before={`${formatDate(row.eaten_on)} · ${mealName(row.meal_type)}`} onChanged={remote.reload} />
                ))}
              </ul>
              {found.length > limit && (
                <button className="button" type="button" onClick={() => setLimit(limit + PAGE)}>
                  Show more
                </button>
              )}
            </Card>
          ) : (
            <EmptyState icon={Utensils} title={entries.length ? 'No matching entries' : 'No entries in this period'}>
              {entries.length ? 'Change the search or the meal.' : 'Choose other dates, or add food to your diary.'}
            </EmptyState>
          )
        }}
      </RemoteView>
    </div>
  )
}
