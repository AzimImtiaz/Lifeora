import { useCallback, useEffect, useRef } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router'
import { useSlide } from './useSlide'

/** Links between the pages of one section. The first one is the section's own address. Sliding over the page opens the one beside it. */
export function Tabs({ label, tabs }: { label: string; tabs: { to: string; label: string; also?: string[] }[] }) {
  const nav = useRef<HTMLElement>(null)
  const { pathname } = useLocation()
  const navigate = useNavigate()
  useSlide(
    useCallback(
      (step) => {
        // Pages behind a tab, such as one student, are left with their own link.
        const here = tabs.findIndex((tab) => tab.to === pathname || tab.also?.includes(pathname))
        const next = here < 0 ? undefined : tabs[here + step]
        if (next) void navigate(next.to)
      },
      [tabs, pathname, navigate],
    ),
  )
  // On a phone the row scrolls sideways, so the current tab is brought into view.
  useEffect(() => {
    const active = nav.current?.querySelector<HTMLElement>('.active')
    if (nav.current && active) nav.current.scrollLeft = active.offsetLeft - nav.current.offsetLeft - 40
  }, [pathname])
  return (
    <nav className="tabs" ref={nav} aria-label={label}>
      {tabs.map((tab, index) =>
        tab.also?.includes(pathname) ? (
          <Link key={tab.to} to={tab.to} className="active" aria-current="true">
            {tab.label}
          </Link>
        ) : (
          <NavLink key={tab.to} to={tab.to} end={index === 0}>
            {tab.label}
          </NavLink>
        ),
      )}
    </nav>
  )
}

/** The pages behind one tab, as a row of links. */
export function SubTabs({ label, tabs }: { label: string; tabs: { to: string; label: string }[] }) {
  return (
    <nav className="segments" aria-label={label}>
      {tabs.map((tab) => (
        <NavLink key={tab.to} to={tab.to}>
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
