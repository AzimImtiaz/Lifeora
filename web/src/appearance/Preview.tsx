import type { CSSProperties } from 'react'
import { BarChart } from '../components/BarChart'
import { Card, Meter } from '../components/ui'
import { Backdrop } from './Backdrop'
import { lookOf } from './engine'
import type { Preferences } from './preferences'

const BARS = [40, 65, 30, 80, 55].map((value, index) => ({ key: String(index), label: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'][index] ?? '', value, text: `${value} min` }))

/** Example content in the look being tried. Nothing in it is the user's data, and nothing in it does anything. */
export function Preview({ prefs, systemIsLight, image }: { prefs: Preferences; systemIsLight: boolean; image?: string }) {
  const look = lookOf(prefs, systemIsLight, image !== undefined)
  const { 'color-scheme': colorScheme, ...vars } = look.vars
  return (
    <div className="preview" role="group" aria-label="Live preview with example content" data-look={look.scheme} style={{ ...vars, colorScheme } as CSSProperties}>
      <Backdrop background={look.background} image={image} />
      <div className="preview-body">
        <p className="preview-title">Your day, your way</p>
        <div className="preview-nav">
          <span className="on">Dashboard</span>
          <span>Study</span>
          <span>Money</span>
        </div>
        <Card title="Example card">
          <p>Body text shows the font, its size and spacing.</p>
          <p className="muted">Quieter text for details, 0123456789.</p>
          <div className="spaced">
            <Meter label="Progress" value="65%" percent={65} />
          </div>
        </Card>
        <Card title="Example chart">
          <BarChart bars={BARS} max={80} highlight="3" />
          <table className="data-table spaced">
            <tbody>
              <tr>
                <th scope="row">Table row</th>
                <td className="number">1,250</td>
              </tr>
            </tbody>
          </table>
        </Card>
        <div className="actions">
          <span className="button primary">Main button</span>
          <span className="button">Button</span>
        </div>
      </div>
    </div>
  )
}
