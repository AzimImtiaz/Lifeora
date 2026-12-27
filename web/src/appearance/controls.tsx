import { useId, type CSSProperties, type ReactNode } from 'react'
import { Segments } from '../components/Tabs'

export function Choice<T extends string>({ label, options, value, onChange }: { label: string; options: Record<T, string>; value: T; onChange: (value: T) => void }) {
  return (
    <div className="control">
      <span className="control-name" aria-hidden="true">
        {label}
      </span>
      <Segments label={label} options={options} value={value} onChange={onChange} />
    </div>
  )
}

export interface Tile {
  label: string
  colors?: string[]
  sample?: ReactNode
  style?: CSSProperties
}
/** Larger choices that show what they look like. */
export function Tiles<T extends string>({ label, tiles, value, onChange }: { label: string; tiles: Record<T, Tile>; value: T | null; onChange: (value: T) => void }) {
  const name = useId()
  return (
    <fieldset className="control">
      <legend>{label}</legend>
      <div className="tiles">
        {(Object.entries(tiles) as [T, Tile][]).map(([key, tile]) => (
          <label key={key} className="tile" style={tile.style}>
            <input type="radio" name={name} checked={value === key} onChange={() => onChange(key)} />
            {tile.colors && (
              <span className="swatch" aria-hidden="true">
                {tile.colors.map((color, index) => (
                  <span key={index} style={{ background: color }} />
                ))}
              </span>
            )}
            {tile.sample && (
              <span className="sample" aria-hidden="true">
                {tile.sample}
              </span>
            )}
            <span>{tile.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export function Slider({ label, value, max, unit = '', step = 1, onChange }: { label: string; value: number; max: number; unit?: string; step?: number; onChange: (value: number) => void }) {
  const id = useId()
  return (
    <div className="control">
      <label className="control-name" htmlFor={id}>
        {label}
      </label>
      <div className="slider">
        <input id={id} type="range" min={0} max={max} step={step} value={value} aria-valuetext={`${value}${unit}`} onChange={(event) => onChange(event.target.valueAsNumber || Number(event.target.value))} />
        <output htmlFor={id}>{`${value}${unit}`}</output>
      </div>
    </div>
  )
}

export function Colors({ label, colors }: { label: string; colors: { label: string; value: string; onChange: (value: string) => void }[] }) {
  return (
    <fieldset className="control">
      <legend>{label}</legend>
      <div className="colors">
        {colors.map((color) => (
          <label key={color.label}>
            <input type="color" value={color.value} onChange={(event) => color.onChange(event.target.value)} />
            {color.label}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export function Switches({ label, switches }: { label: string; switches: { label: string; on: boolean; disabled?: boolean; onChange: (on: boolean) => void }[] }) {
  return (
    <fieldset className="control">
      <legend>{label}</legend>
      <div className="switches">
        {switches.map((item) => (
          <label key={item.label}>
            <input type="checkbox" checked={item.on} disabled={item.disabled} onChange={(event) => item.onChange(event.target.checked)} />
            {item.label}
          </label>
        ))}
      </div>
    </fieldset>
  )
}
