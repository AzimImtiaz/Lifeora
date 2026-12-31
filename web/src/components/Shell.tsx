import { ArrowUpRight, CalendarRange, ClipboardList, GraduationCap, LayoutDashboard, Menu, MoonStar, PanelLeftClose, PanelLeftOpen, Search, Settings, Sparkles, UserRound, X, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate, useNavigation } from 'react-router'
import { AppearanceProvider } from '../appearance/AppearanceProvider'
import { useAuth } from '../auth/context'
import { readStorage, writeStorage } from '../lib/storage'
import { MODULES } from '../modules'
import { isNative } from '../native'
import { SECTIONS, useOrder, type SectionName } from '../sections'
import { useAssistant } from '../ai/useAssistant'
import { useAutomaticBackup } from '../backup/useAutomaticBackup'
import { useDailyReminder } from '../reminders/useDailyReminder'
import { useTaskReminders } from '../tasks/reminders'
import { UpdateBar } from '../updates/UpdateBar'
import { WaitingBar } from '../waiting/WaitingBar'
import { Logo, Wordmark } from './Logo'
import { CLASSIC_LINK } from './ui'

const SIDEBAR_KEY = 'syntra-sidebar'
const DASHBOARD = { to: '/', label: 'Dashboard', icon: LayoutDashboard }
/** These live only in the account, so they appear once accounts are set up. */
const IN_ACCOUNT: Partial<Record<SectionName, LucideIcon>> = { planner: CalendarRange, tuition: GraduationCap, trackers: ClipboardList, islamic: MoonStar }

function useSectionLinks() {
  const { order } = useOrder()
  const { status } = useAuth()
  return order.flatMap((name) => {
    const icon = MODULES.find((module) => module.id === name)?.icon ?? (status === 'unavailable' ? undefined : IN_ACCOUNT[name])
    return icon ? [{ to: `/${name}`, label: SECTIONS[name], icon }] : []
  })
}

function NavItem({ to, label, icon: Icon, count = 0 }: { to: string; label: string; icon: LucideIcon; count?: number }) {
  return (
    <NavLink to={to} end={to === '/'} title={label}>
      <Icon aria-hidden="true" />
      <span className="nav-label">{label}</span>{' '}
      {count > 0 && (
        <span className="badge">
          {count > 99 ? '99+' : count} <span className="sr-only">need attention</span>
        </span>
      )}
    </NavLink>
  )
}

function NavLinks({ taskCount, assistant }: { taskCount: number; assistant: boolean }) {
  const { status } = useAuth()
  const links = useSectionLinks()
  return (
    <>
      <NavItem {...DASHBOARD} />
      {status === 'signedIn' && <NavItem to="/search" label="Search" icon={Search} />}
      <hr />
      {links.map((link) => (
        <NavItem key={link.to} {...link} count={link.to === '/tasks' ? taskCount : 0} />
      ))}
      {assistant && <NavItem to="/assistant" label="AI Assistant" icon={Sparkles} />}
      <hr />
      {status === 'signedIn' && <NavItem to="/account" label="Account" icon={UserRound} />}
      {status === 'signedOut' && <NavItem to="/login" label="Sign in" icon={UserRound} />}
      <NavItem to="/settings" label="Settings" icon={Settings} />
      {!isNative() && (
        <a {...CLASSIC_LINK} title="Classic app">
          <ArrowUpRight aria-hidden="true" />
          <span className="nav-label">
            Classic app<span className="sr-only"> (opens in a new tab)</span>
          </span>
        </a>
      )}
    </>
  )
}

export function Shell() {
  return (
    <AppearanceProvider>
      <Frame />
    </AppearanceProvider>
  )
}

function Frame() {
  /** Alternates, so the page transition starts again on every page without loading anything twice. */
  const [turn, setTurn] = useState(0)
  const taskCount = useTaskReminders()?.total ?? 0
  const assistant = useAssistant()
  const links = useSectionLinks()
  useDailyReminder()
  useAutomaticBackup()
  const [collapsed, setCollapsed] = useState(() => readStorage(SIDEBAR_KEY) === 'collapsed')
  const menu = useRef<HTMLDialogElement>(null)
  const main = useRef<HTMLElement>(null)
  const { pathname } = useLocation()
  const previousPath = useRef(pathname)
  const navigate = useNavigate()
  const opening = useNavigation().state !== 'idle'
  const signedIn = useAuth().status === 'signedIn'

  useEffect(() => {
    if (!signedIn) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'k' || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || document.querySelector('dialog[open]')) return
      event.preventDefault()
      void navigate('/search')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [signedIn, navigate])

  useEffect(() => {
    if (previousPath.current === pathname) return
    previousPath.current = pathname
    menu.current?.close()
    window.scrollTo(0, 0)
    // The search page has already put the cursor in its field.
    if (!(document.activeElement instanceof HTMLInputElement && main.current?.contains(document.activeElement))) main.current?.focus({ preventScroll: true })
    setTurn((value) => 1 - value)
  }, [pathname])

  const toggleSidebar = () => {
    setCollapsed(!collapsed)
    writeStorage(SIDEBAR_KEY, collapsed ? 'open' : 'collapsed')
  }

  return (
    <div className={collapsed ? 'shell collapsed' : 'shell'}>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      {opening && <div className="progress-line" role="status" aria-label="Opening the page" />}
      <aside className="sidebar">
        <Link className="brand" to="/" aria-label="LIFEORA home">
          <Logo />
          <span className="nav-label">
            <Wordmark />
          </span>
        </Link>
        <nav aria-label="Main">
          <NavLinks taskCount={taskCount} assistant={assistant} />
        </nav>
        <button className="collapse" type="button" onClick={toggleSidebar} aria-expanded={!collapsed} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
          {collapsed ? <PanelLeftOpen aria-hidden="true" /> : <PanelLeftClose aria-hidden="true" />}
          <span className="nav-label">Collapse</span>
        </button>
      </aside>

      <main id="main" ref={main} tabIndex={-1} data-turn={turn}>
        <WaitingBar />
        <UpdateBar />
        <Outlet />
      </main>

      <nav className="bottom-bar" aria-label="Quick">
        {[DASHBOARD, ...links.slice(0, 3)].map((link) => (
          <NavItem key={link.to} {...link} count={link.to === '/tasks' ? taskCount : 0} />
        ))}
        <button type="button" onClick={() => menu.current?.showModal()} aria-haspopup="dialog">
          <Menu aria-hidden="true" />
          <span className="nav-label">More</span>
        </button>
      </nav>

      <dialog className="menu" ref={menu} aria-label="Menu" onClick={(event) => event.target === menu.current && menu.current.close()}>
        <div className="menu-panel">
          <div className="menu-head">
            <span className="brand">
              <Logo />
              <Wordmark />
            </span>
            <button className="icon-button" type="button" onClick={() => menu.current?.close()} aria-label="Close menu">
              <X aria-hidden="true" />
            </button>
          </div>
          <nav aria-label="All pages">
            <NavLinks taskCount={taskCount} assistant={assistant} />
          </nav>
        </div>
      </dialog>
    </div>
  )
}
