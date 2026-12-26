export interface Bar {
  key: string
  label: string
  /** null leaves a gap for "no data". */
  value: number | null
  /** The value in words, shown on hover and above the highlighted bar. */
  text: string
}

/** Decorative for screen readers: always pair it with a table holding the same numbers. */
export function BarChart({ bars, max, highlight }: { bars: Bar[]; max: number; highlight?: string }) {
  return (
    <div className="bar-chart" aria-hidden="true">
      {bars.map(({ key, label, value, text }) => (
        <div className="bar-column" key={key}>
          <div className="bar-plot">
            <span className="bar-tip">{`${label}: ${text}`}</span>
            {key === highlight && value !== null && <span className="bar-value">{text}</span>}
            <div className={key === highlight ? 'bar highlight' : 'bar'} style={{ height: `${max > 0 ? ((value ?? 0) / max) * 100 : 0}%` }} />
          </div>
          <span className="bar-label">{label}</span>
        </div>
      ))}
    </div>
  )
}
