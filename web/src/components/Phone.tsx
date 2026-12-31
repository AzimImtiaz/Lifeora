import { Ellipsis, SlidersHorizontal } from 'lucide-react'
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { Card } from './ui'

const PHONE = '(max-width: 600px)'
const watch = (onChange: () => void) => {
  const media = matchMedia(PHONE)
  media.addEventListener('change', onChange)
  return () => media.removeEventListener('change', onChange)
}

/** A narrow screen, where only what is needed every day is open from the start. */
export const usePhone = () => useSyncExternalStore(watch, () => matchMedia(PHONE).matches)

/** The filters of a list, inside its toolbar. On a phone they are behind one button, which says how many are in use. */
export function Filters({ inUse, children }: { inUse: (string | undefined | null | false)[]; children: ReactNode }) {
  const phone = usePhone()
  const count = inUse.filter(Boolean).length
  if (!phone) return children
  return (
    <details className="filters">
      <summary className="button">
        <SlidersHorizontal aria-hidden="true" />
        {count ? `Search and filter, ${count} in use` : 'Search and filter'}
      </summary>
      <div className="toolbar">{children}</div>
    </details>
  )
}

/** The buttons of one line in a list. On a phone they are behind one small button; `main` stays in sight. */
export function RowActions({ name, main, children }: { name: string; main?: ReactNode; children: ReactNode }) {
  const phone = usePhone()
  const [open, setOpen] = useState(false)
  return (
    <div className={phone && !open && !main ? 'actions folded' : 'actions'}>
      {main}
      {(!phone || open) && children}
      {phone && (
        <button className="icon-button" type="button" aria-expanded={open} aria-label={`More for ${name}`} onClick={() => setOpen(!open)}>
          <Ellipsis aria-hidden="true" />
        </button>
      )}
    </div>
  )
}

/** A card that shows only its title on a phone until it is opened. `when` can leave it an ordinary card. */
export function FoldCard({ title, hint, aside, className = '', when = true, children }: { title: string; hint?: string; aside?: ReactNode; className?: string; when?: boolean; children: ReactNode }) {
  const phone = usePhone()
  if (!phone || !when)
    return (
      <Card title={title} aside={aside} className={className}>
        {children}
      </Card>
    )
  return (
    <section className={`card fold ${className}`} aria-label={title}>
      <details>
        <summary>
          <h2>{title}</h2>
          {hint && <span className="muted">{hint}</span>}
        </summary>
        <div className="fold-body">
          {children}
          {aside && <div className="fold-aside">{aside}</div>}
        </div>
      </details>
    </section>
  )
}

/** Whether the address asked for something, such as `?add=1`. It is taken out, so going back does not ask again. */
export function useAsked(name: string) {
  const [params, setParams] = useSearchParams()
  const [asked] = useState(() => params.has(name))
  const there = params.has(name)
  useEffect(() => {
    if (!there) return
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        next.delete(name)
        return next
      },
      { replace: true },
    )
  }, [there, name, setParams])
  return asked
}
