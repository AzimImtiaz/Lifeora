import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Plugin } from 'vite'
import { migrations, SUPABASE } from './schema.ts'

const FILE = resolve(import.meta.dirname, '../src/offline/database.bin')
const MARK = `${FILE}.sha256`

/**
 * Makes the empty database that the app takes along for working without a connection, from the same migrations as the
 * server's. It holds no entries. It is made again only when a migration changed.
 */
export function offlineDatabase(): Plugin {
  return {
    name: 'lifeora-offline-database',
    async buildStart() {
      if (process.env.VITEST) return
      const steps = [SUPABASE, ...migrations().map(({ sql }) => sql)]
      const version = readFileSync(resolve(import.meta.dirname, '../node_modules/@electric-sql/pglite/package.json'), 'utf8')
      const mark = createHash('sha256')
        .update([version, ...steps].join('\n'))
        .digest('hex')
      if (existsSync(FILE) && existsSync(MARK) && readFileSync(MARK, 'utf8') === mark) return
      const { PGlite } = await import('@electric-sql/pglite')
      const db = new PGlite()
      for (const sql of steps) await db.exec(sql)
      writeFileSync(FILE, Buffer.from(await (await db.dumpDataDir('gzip')).arrayBuffer()))
      writeFileSync(MARK, mark)
      await db.close()
    },
  }
}
