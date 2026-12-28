import { PGlite } from '@electric-sql/pglite'
import { migrations, SUPABASE } from '../../scripts/schema.ts'
import { createEngine } from '../../src/offline/engine.ts'

/** Stands for the storage of a browser, which jsdom does not have. The real one is checked in Chrome. */
export const places = new Map<string, unknown>()
export const troubles = { full: false }
const named = (place: string, start: string) => [...places.keys()].filter((name) => name.startsWith(`${place}/${start}`)).sort()
export const store = {
  get: async (place: string, key: string) => places.get(`${place}/${key}`),
  all: async (place: string, start: string) => named(place, start).map((name) => places.get(name)),
  keys: async (place: string, start: string) => named(place, start).map((name) => name.slice(place.length + 1)),
  put: async (entries: [string, string, unknown][]) => {
    if (troubles.full) throw new DOMException('full', 'QuotaExceededError')
    for (const [place, key, value] of entries)
      if (value === undefined) places.delete(`${place}/${key}`)
      else places.set(`${place}/${key}`, value)
  },
  clear: async (place: string, start: string) => void named(place, start).forEach((name) => places.delete(name)),
}

let ready: Promise<Blob> | undefined
/** The empty database is made once, the way the build does it. */
const empty = () =>
  (ready ??= (async () => {
    const db = new PGlite()
    for (const sql of [SUPABASE, ...migrations().map((one) => one.sql)]) await db.exec(sql)
    const made = await db.dumpDataDir('none')
    await db.close()
    return made
  })())
export async function startEngine(userId: string) {
  const db = new PGlite({ loadDataDir: await empty() })
  return { ...(await createEngine(db as never, userId)), stop: () => void db.close().catch(() => undefined) }
}
