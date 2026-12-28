import { PGlite } from '@electric-sql/pglite'
import ready from './database.bin?url'
import { createEngine, type Engine } from './engine'

/** The database works here, beside the page, so the page stays smooth. */
let engine: Promise<Engine>
type Call = { id: number; name: 'start' | keyof Engine; args: unknown[] }

const start = async (userId: string) => {
  const db = new PGlite({ loadDataDir: await (await fetch(ready)).blob() })
  await db.waitReady
  return createEngine(db, userId)
}

onmessage = async ({ data: { id, name, args } }: MessageEvent<Call>) => {
  try {
    if (name === 'start') {
      engine = start(...(args as [string]))
      await engine
      return postMessage({ id })
    }
    const work = (await engine)[name] as (...args: unknown[]) => Promise<unknown>
    postMessage({ id, result: await work(...args) })
  } catch (error) {
    postMessage({ id, error: String(error) })
  }
}
