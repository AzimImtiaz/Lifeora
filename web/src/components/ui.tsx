import { ArrowLeft, ArrowUpRight, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import type { LogRecord } from '../modules'
import { BRAND } from '../lib/brand'
import { formatDate } from '../lib/format'
import { isNative } from '../native'

/**
 * One named tab, so two copies are not left open. The fragment stops the browser from reloading
 * a tab that is already open, which would lose anything half-typed there.
 */
export const CLASSIC_LINK = { href: `${import.meta.env.BASE_URL}classic/index.html#open`, target: 'syntra-classic' }

export function PageHeader({ title, summary, action }: { title: string; summary: string; action?: ReactNode }) {
  return (
    <header className="page-header">
      <title>{`${title} · ${BRAND}`}</title>
      <div>
        <h1>{title}</h1>
        <p>{summary}</p>
      </div>
      {action}
    </header>
  )
}

export function Card({ title, aside, className = '', children }: { title: string; aside?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={`card ${className}`} aria-label={title}>
      <div className="card-head">
        <h2>{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  )
}

export function Meter({ label, value, percent, over = false }: { label: string; value: string; percent: number; over?: boolean }) {
  return (
    <div className="meter">
      <div className="meter-head">
        <span>{label}</span>
        <span className="meter-value">{value}</span>
      </div>
      <div className="track" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-valuetext={value}>
        <div className={over ? 'fill over' : 'fill'} style={{ width: `${percent}%` }} />
      </div>
    </div>
  )
}

export function EmptyState({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children: ReactNode }) {
  return (
    <div className="empty">
      <Icon aria-hidden="true" />
      <h2>{title}</h2>
      <p>{children}</p>
    </div>
  )
}

export function RecordList({ records, icons }: { records: (LogRecord & { icon?: LucideIcon })[]; icons?: boolean }) {
  return (
    <ul className="records">
      {records.map(({ id, title, detail, date, icon: Icon }) => (
        <li key={id}>
          {icons && Icon && <Icon aria-hidden="true" />}
          <div>
            <strong>{title}</strong>
            <span>{detail}</span>
          </div>
          {date && <time dateTime={date}>{formatDate(date, { day: 'numeric', month: 'short' })}</time>}
        </li>
      ))}
    </ul>
  )
}

export function ClassicLink({ children, primary = false }: { children: ReactNode; primary?: boolean }) {
  // The classic app keeps its entries in the browser, so the Android app has none of them.
  if (isNative()) return null
  return (
    <a className={primary ? 'button primary' : 'button'} {...CLASSIC_LINK}>
      {children}
      <ArrowUpRight aria-hidden="true" />
      <span className="sr-only">(opens in a new tab)</span>
    </a>
  )
}

/** Short numbers with their names, side by side. */
export function Figures({ figures }: { figures: [string, string | number][] }) {
  return (
    <dl className="summary compact">
      {figures.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  )
}

export function Failure({ children }: { children?: string }) {
  return children ? (
    <p className="error" role="alert">
      {children}
    </p>
  ) : null
}

export function BackLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="back-link">
      <ArrowLeft aria-hidden="true" />
      {children}
    </Link>
  )
}

/** The numbers of a chart for screen readers. */
export function HiddenTable({ caption, columns, rows }: { caption: string; columns: string[]; rows: (string | number)[][] }) {
  return (
    <div className="sr-only">
      <table>
        <caption>{caption}</caption>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column} scope="col">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([head, ...cells]) => (
            <tr key={head}>
              <th scope="row">{head}</th>
              {cells.map((cell, index) => (
                <td key={index}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
