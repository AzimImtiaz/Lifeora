import { BRAND, TAGLINE } from '../lib/brand'
import { WordmarkShape } from './Logo'

/** The same screen as in index.html, where its styles are, so nothing jumps while the first page is on its way. */
export function Opening() {
  return (
    <div className="boot" role="status" aria-label={`${BRAND} is loading`}>
      <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" width="112" height="112" />
      <svg viewBox="0 0 98 18" aria-hidden="true">
        <WordmarkShape />
      </svg>
      <p>{TAGLINE}</p>
      <i />
    </div>
  )
}
