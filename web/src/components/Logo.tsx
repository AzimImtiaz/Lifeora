import { BRAND } from '../lib/brand'

/** An L that holds an O: a life inside its own system. */
export function Logo() {
  return (
    <svg className="logo" viewBox="4 3.5 24 25" aria-hidden="true">
      <path className="logo-b" d="M7 6v12.5a7.5 7.5 0 0 0 7.5 7.5H25" />
      <circle className="logo-a" cx="19" cy="13" r="6" />
    </svg>
  )
}

export const WordmarkShape = () => (
  <>
    <path d="M2 2v14h8M15.5 2v14M22 16V2h8M22 9h6.5M43 2h-8v14h8M35 9h6.5M69 16V2h5.5a4.2 4.2 0 0 1 0 8.4H69M74 10.4l5 5.6M83 16l6.5-14L96 16" />
    <circle cx="55.5" cy="9" r="7" />
  </>
)

/** LIFEORA in its own letters. The O repeats the ring of the logo, and the A has no crossbar. */
export function Wordmark() {
  return (
    <svg className="wordmark" viewBox="0 0 98 18" role="img" aria-label={BRAND}>
      <WordmarkShape />
    </svg>
  )
}
