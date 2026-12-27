import type { CSSProperties } from 'react'
import type { Background } from './preferences'

const LAYERS: Partial<Record<Background, number>> = { gradient: 1, aurora: 3, mesh: 4, glow: 2, shift: 3, minimal: 1 }
/** Spread evenly without looking like a pattern. The same every time, so nothing jumps. */
const PARTICLES = Array.from({ length: 22 }, (_, i) => ({ left: `${(i * 61.8 + 7) % 100}%`, size: `${4 + ((i * 5) % 7)}px`, wait: `${-((i * 37) % 100) / 100}`, pace: `${0.7 + ((i * 3) % 7) / 10}` }))

/** Decoration behind the page. It moves with CSS only, by transform and opacity, so the page itself is never laid out or drawn again. */
/** With `top` it is drawn once more in front of the page, but only behind the phone's clock: see app.css. */
export function Backdrop({ background, image, top }: { background: Background; image?: string; top?: boolean }) {
  if (background === 'plain') return null
  return (
    <div className={`backdrop ${background}${top ? ' top' : ''}`} aria-hidden="true">
      <div className="backdrop-layers">
        {background === 'image' && image && <img src={image} alt="" />}
        {background === 'particles'
          ? PARTICLES.map(({ left, size, wait, pace }) => <i key={left} style={{ left, width: size, height: size, '--wait': wait, '--pace': pace } as CSSProperties} />)
          : Array.from({ length: LAYERS[background] ?? 0 }, (_, i) => <i key={i} />)}
      </div>
    </div>
  )
}
