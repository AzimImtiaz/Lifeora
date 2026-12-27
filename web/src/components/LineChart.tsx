import { useState } from 'react'
import { dayCount } from '../lib/period'
import { formatDate, formatNumber } from '../lib/format'

export interface Point {
  day: string
  value: number
}

/** Round axis steps that cover the values. The axis does not start at 0, as small changes matter here. */
export function scaleOf(values: number[]) {
  const low = Math.min(...values)
  const high = Math.max(...values)
  const rough = (high - low || Math.max(1, high * 0.1)) / 3
  const power = 10 ** Math.floor(Math.log10(rough))
  const step = power * ([1, 2, 5].find((size) => size * power >= rough) ?? 10)
  const first = Math.max(0, Math.floor(low / step) * step)
  const count = Math.max(1, Math.ceil((high - first) / step - 1e-9))
  return Array.from({ length: count + 1 }, (_, index) => Number((first + index * step).toFixed(6)))
}

/** One value over time, spaced by date. Decorative for screen readers: pair it with a table or list. */
export function LineChart({ points, unit, target }: { points: Point[]; unit: string; target?: number }) {
  const [shown, setShown] = useState<number>()
  const first = points[0]
  const last = points.at(-1)
  if (!first || !last) return null
  const ticks = scaleOf([...points.map((point) => point.value), ...(target === undefined ? [] : [target])])
  const bottom = ticks[0] ?? 0
  const height = (ticks.at(-1) ?? 1) - bottom
  const days = dayCount(first.day, last.day)
  const x = (day: string) => (days ? (dayCount(first.day, day) / days) * 100 : 50)
  const y = (value: number) => (1 - (value - bottom) / height) * 100
  const active = shown === undefined ? undefined : points[shown]
  return (
    <div className="line-chart" aria-hidden="true">
      <div className="line-axis">
        {ticks.map((tick) => (
          <span key={tick} style={{ top: `${y(tick)}%` }}>
            {formatNumber(tick)}
          </span>
        ))}
      </div>
      <div
        className="line-plot"
        onPointerLeave={() => setShown(undefined)}
        onPointerMove={(event) => {
          const box = event.currentTarget.getBoundingClientRect()
          const at = ((event.clientX - box.left) / box.width) * 100
          const distances = points.map((point) => Math.abs(x(point.day) - at))
          setShown(distances.indexOf(Math.min(...distances)))
        }}
      >
        {ticks.map((tick) => (
          <span key={tick} className="line-grid" style={{ top: `${y(tick)}%` }} />
        ))}
        {target !== undefined && (
          <span className="line-target" style={{ top: `${y(target)}%` }}>
            <span>{`Goal ${formatNumber(target)} ${unit}`}</span>
          </span>
        )}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none">
          <polyline points={points.map((point) => `${x(point.day)},${y(point.value)}`).join(' ')} />
        </svg>
        {points.map((point, index) => (points.length <= 40 || index === shown) && <span key={point.day} className={index === shown ? 'line-dot active' : 'line-dot'} style={{ left: `${x(point.day)}%`, top: `${y(point.value)}%` }} />)}
        {active && (
          <>
            <span className="line-cross" style={{ left: `${x(active.day)}%` }} />
            <span className="line-tip" style={x(active.day) > 50 ? { right: `${100 - x(active.day)}%` } : { left: `${x(active.day)}%` }}>{`${formatDate(active.day)}: ${formatNumber(active.value)} ${unit}`}</span>
          </>
        )}
      </div>
      <div className="line-days">
        <span>{formatDate(first.day)}</span>
        {days > 0 && <span>{formatDate(last.day)}</span>}
      </div>
    </div>
  )
}
