import { readStorage, writeStorage } from '../lib/storage'

/** What this device knows about AI for each account. Whether AI is allowed is decided by the server at every request; this only decides what is shown. */
const KEY = 'lifeora-ai'
const DAY = 86_400_000
/** Tells the menu that something changed. */
export const AI_CHANGED = 'lifeora-ai-changed'
export interface AiChoice {
  /** The person does not want to see AI. */
  off: boolean
  /** The server said that this account has AI, the last time it was asked. */
  offered: boolean
  asked: number
  /** The services whose notice this person has accepted. */
  agreed: string[]
}
const NONE: AiChoice = { off: false, offered: false, asked: 0, agreed: [] }

function everyone(): Record<string, Partial<AiChoice>> {
  try {
    const saved: unknown = JSON.parse(readStorage(KEY) ?? '{}')
    return typeof saved === 'object' && saved !== null ? (saved as Record<string, Partial<AiChoice>>) : {}
  } catch {
    return {}
  }
}
export function readChoice(userId: string): AiChoice {
  const own = everyone()[userId] ?? {}
  return { off: own.off === true, offered: own.offered === true, asked: Number(own.asked) || 0, agreed: Array.isArray(own.agreed) ? own.agreed : [] }
}
export function saveChoice(userId: string, change: Partial<AiChoice>): AiChoice {
  const next = { ...NONE, ...readChoice(userId), ...change }
  writeStorage(KEY, JSON.stringify({ ...everyone(), [userId]: next }))
  window.dispatchEvent(new Event(AI_CHANGED))
  return next
}
export const knowsOffer = ({ asked }: AiChoice) => Date.now() >= asked && Date.now() - asked < DAY
