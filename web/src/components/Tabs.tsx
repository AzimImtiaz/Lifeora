import { useEffect, useRef } from 'react'
import { NavLink, useLocation } from 'react-router'

/** Links between the pages of one section. The first one is the section's own address. */
export function Tabs({ label, tabs }: { label: string; tabs: { to: string; label: string }[] }) {
  const nav = useRef<HTMLElement>(null)
  const { pathname } = useLocation()
  // On a phone the row scrolls sideways, so the current tab is brought into view.
  useEffect(() => {
    const active = nav.current?.querySelector<HTMLElement>('.active')
    if (nav.current && active) nav.current.scrollLeft = active.offsetLeft - nav.current.offsetLeft - 40
  }, [pathname])
  return (
    <nav className="tabs" ref={nav} aria-label={label}>
      {tabs.map((tab, index) => (
        <NavLink key={tab.to} to={tab.to} end={index === 0}>
          {tab.label}
        </NavLink>
      ))}
    </nav>
  )
}

/** A row of buttons where one is chosen. */
export function Segments<T extends string>({ label, options, value, onChange }: { label: string; options: Record<T, string>; value: T; onChange: (value: T) => void }) {
  return (
    <div className="segments" role="group" aria-label={label}>
      {(Object.entries(options) as [T, string][]).map(([option, text]) => (
        <button key={option} type="button" aria-pressed={option === value} onClick={() => onChange(option)}>
          {text}
        </button>
      ))}
    </div>
  )
}
