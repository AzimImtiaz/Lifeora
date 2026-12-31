import { readStorage, writeStorage } from '../lib/storage'

declare const __APP_VERSION__: string
/** The version of this copy of the app, from package.json. */
export const VERSION = __APP_VERSION__

const PROJECT = 'AzimImtiaz/Lifeora'
const LATEST = `https://api.github.com/repos/${PROJECT}/releases/latest`
/** Fixed addresses, so an answer from the internet can never send anybody to another place. */
export const DOWNLOAD = `https://github.com/${PROJECT}/releases/latest/download/LIFEORA-release.apk`
export const RELEASE_PAGE = `https://github.com/${PROJECT}/releases/latest`

const KEY = 'lifeora-updates'
export const CHANGED = 'lifeora-updates-changed'
const DAY = 24 * 60 * 60 * 1000

export interface Updates {
  /** Whether LIFEORA looks by itself, once a day. */
  on: boolean
  /** When it last got an answer. */
  checked: number
  /** The newest version that was found. */
  latest: string
  /** The versions for which the person chose Later, and for which the phone showed a notification. */
  later: string
  told: string
}
const numbers = (version: string) => /^(\d{1,6})\.(\d{1,6})\.(\d{1,6})$/.exec(version)?.slice(1).map(Number)

/** Compares part by part, because 1.10.0 comes after 1.9.0. */
export function isNewer(version: string, than: string) {
  const [a, b] = [numbers(version), numbers(than)]
  if (!a || !b) return false
  const at = a.findIndex((part, index) => part !== b[index])
  return at >= 0 && (a[at] ?? 0) > (b[at] ?? 0)
}

export function readUpdates(): Updates {
  let saved: Partial<Record<keyof Updates, unknown>> = {}
  try {
    saved = (JSON.parse(readStorage(KEY) ?? '{}') as typeof saved | null) ?? {}
  } catch {
    // Starts again with nothing.
  }
  const version = (value: unknown) => (typeof value === 'string' && numbers(value) ? value : '')
  return { on: saved.on !== false, checked: typeof saved.checked === 'number' ? saved.checked : 0, latest: version(saved.latest), later: version(saved.later), told: version(saved.told) }
}
export function saveUpdates(change: Partial<Updates>) {
  writeStorage(KEY, JSON.stringify({ ...readUpdates(), ...change }))
  window.dispatchEvent(new Event(CHANGED))
}

/** Asks GitHub for the newest published version. Nothing about the person or the phone's LIFEORA goes along. */
export async function checkForUpdate(): Promise<string> {
  const answer = await fetch(LATEST, { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', signal: AbortSignal.timeout(15_000) })
  if (!answer.ok) throw new Error(`GitHub answered ${answer.status}`)
  const { tag_name: tag } = (await answer.json()) as { tag_name?: unknown }
  const latest = typeof tag === 'string' ? tag.replace(/^v/, '') : ''
  if (!numbers(latest)) throw new Error('The answer has no version')
  saveUpdates({ latest, checked: Date.now() })
  return latest
}

/** A clock that was set back must not stop the checks. */
export const isTimeToCheck = ({ on, checked }: Updates, now = Date.now()) => on && (now - checked >= DAY || checked > now)
