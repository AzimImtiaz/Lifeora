import { ArrowDown, ArrowUp } from 'lucide-react'
import { useState } from 'react'
import { useAuth } from '../auth/context'
import { FoldCard } from '../components/Phone'
import { moveSection, resetOrder, SECTIONS, useOrder, type SectionName } from '../sections'

const IN_ACCOUNT: SectionName[] = ['planner', 'tuition', 'trackers', 'islamic']

/** The person's own order for the menu, the bottom bar and the dashboard. */
export function SectionOrder() {
  const { order, changed } = useOrder()
  const { status } = useAuth()
  const [said, setSaid] = useState('')
  const sections = order.filter((name) => status !== 'unavailable' || !IN_ACCOUNT.includes(name))
  const move = (name: SectionName, by: 1 | -1, button: HTMLButtonElement) => {
    moveSection(name, by)
    setSaid(`${SECTIONS[name]} is now number ${sections.indexOf(name) + by + 1} of ${sections.length}`)
    // Moving the line takes the focus away from its button in some browsers.
    requestAnimationFrame(() => (button.disabled ? button.parentElement?.querySelector<HTMLButtonElement>('button:enabled') : button)?.focus())
  }
  return (
    <FoldCard title="Order of sections">
      <p className="muted card-line">Used for the menu and the dashboard. On a phone the first three are also at the bottom of the screen.</p>
      <ol className="records section-order">
        {sections.map((name, index) => (
          <li key={name}>
            <div>
              <strong>{SECTIONS[name]}</strong>
            </div>
            <div className="actions">
              <button className="icon-button" type="button" disabled={index === 0} aria-label={`Move ${SECTIONS[name]} up`} onClick={(event) => move(name, -1, event.currentTarget)}>
                <ArrowUp aria-hidden="true" />
              </button>
              <button className="icon-button" type="button" disabled={index === sections.length - 1} aria-label={`Move ${SECTIONS[name]} down`} onClick={(event) => move(name, 1, event.currentTarget)}>
                <ArrowDown aria-hidden="true" />
              </button>
            </div>
          </li>
        ))}
      </ol>
      <p className="sr-only" role="status">
        {said}
      </p>
      {changed && (
        <button className="button" type="button" onClick={resetOrder}>
          Back to the usual order
        </button>
      )}
    </FoldCard>
  )
}
