import { readStorage, writeStorage } from '../lib/storage'

/** Totals that have not reached the account yet, so closing the app in the middle loses nothing. */
export type Kept = Record<string, number>
const keyFor = (userId: string) => `lifeora-tasbih:${userId}`
export const nameKey = (day: string, dhikr: string) => `${day}|${dhikr}`

export function readKept(userId: string): Kept {
  try {
    const kept = JSON.parse(readStorage(keyFor(userId)) ?? '{}') as Kept
    return Object.fromEntries(Object.entries(kept).filter(([key, total]) => /^\d{4}-\d{2}-\d{2}\|./.test(key) && Number.isInteger(total) && total >= 0))
  } catch {
    return {}
  }
}
export const writeKept = (userId: string, kept: Kept) => writeStorage(keyFor(userId), JSON.stringify(kept))

/** Sends what is kept. A total that grew meanwhile stays for the next time. Returns what was sent. */
export async function sendKept(userId: string, send: (day: string, dhikr: string, total: number) => Promise<void>): Promise<Kept> {
  const sent: Kept = {}
  for (const [key, total] of Object.entries(readKept(userId))) {
    await send(key.slice(0, 10), key.slice(11), total)
    sent[key] = total
    const now = readKept(userId)
    if (now[key] === total) writeKept(userId, Object.fromEntries(Object.entries(now).filter(([name]) => name !== key)))
  }
  return sent
}
