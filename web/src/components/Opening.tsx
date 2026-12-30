import { BRAND, TAGLINE } from '../lib/brand'
import { WordmarkShape } from './Logo'

/** The same screen as in index.html, where its styles are, so nothing jumps while the first page is on its way. */
export function Opening() {
  return (
    <div className="boot" role="status" aria-label={`${BRAND} is loading`}>
      <svg className="boot-mark" viewBox="0 0 32 32" aria-hidden="true">
        <rect width="32" height="32" rx="8" fill="#0d1522" />
        <g fill="none" strokeWidth="3.2" strokeLinecap="round" transform="translate(16 16) scale(0.86) translate(-16 -16)">
          <path stroke="#e8eef6" d="M7 6v12.5a7.5 7.5 0 0 0 7.5 7.5H25" />
          <circle stroke="#7fd6a6" cx="19" cy="13" r="6" />
        </g>
      </svg>
      <svg className="boot-name" viewBox="0 0 98 18" aria-hidden="true">
        <WordmarkShape />
      </svg>
      <p>{TAGLINE}</p>
      <i />
    </div>
  )
}
