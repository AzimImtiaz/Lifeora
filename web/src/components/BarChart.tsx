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

export interface BarPair {
  key: string
  label: string
  first: Omit<Bar, 'key' | 'label'>
  second: Omit<Bar, 'key' | 'label'>
}

/** Two values side by side on one scale. Also decorative for screen readers: pair it with a table. */
export function PairChart({ pairs, max, names }: { pairs: BarPair[]; max: number; names: [string, string] }) {
  const height = (value: number | null) => ({ height: `${max > 0 ? ((value ?? 0) / max) * 100 : 0}%` })
  return (
    <div aria-hidden="true">
      <p className="legend">
        <span className="key" />
        {names[0]}
        <span className="key highlight" />
        {names[1]}
      </p>
      <div className="bar-chart">
        {pairs.map(({ key, label, first, second }) => (
          <div className="bar-column" key={key}>
            <div className="bar-plot pair">
              <span className="bar-tip">{`${label}: ${names[0].toLowerCase()} ${first.text}, ${names[1].toLowerCase()} ${second.text}`}</span>
              <div className="bar" style={height(first.value)} />
              <div className="bar highlight" style={height(second.value)} />
            </div>
            <span className="bar-label">{label}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
