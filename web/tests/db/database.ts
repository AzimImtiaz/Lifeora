import { PGlite, type Transaction } from '@electric-sql/pglite'
import { migrations, SUPABASE } from '../../scripts/schema.ts'

export const ALICE = '00000000-0000-4000-8000-00000000000a'
export const BOB = '00000000-0000-4000-8000-00000000000b'

/** `before` runs SQL just before the migration with that name, to check that it keeps existing data. */
export async function createDatabase(before: Record<string, string> = {}) {
  const db = new PGlite()
  await db.exec(SUPABASE)
  // Exists before the migrations run, like an account created while setting up the project.
  await db.query(`insert into auth.users (id, email) values ($1, 'alice@example.test')`, [ALICE])
  for (const { file, sql } of migrations()) {
    try {
      await db.exec(before[file] ?? '')
      await db.exec(sql)
    } catch (error) {
      throw new Error(`${file}: ${String(error)}`, { cause: error })
    }
  }
  await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, 'bob@example.test', '{"display_name":"  Bob  "}')`, [BOB])

  /** Runs statements the way the API does for a signed-in user, or for a visitor when user is null. */
  const as = <T>(user: string | null, work: (tx: Transaction) => Promise<T>, claims: Record<string, unknown> = {}) =>
    db.transaction(async (tx) => {
      await tx.query(`select set_config('request.jwt.claims', $1, true)`, [user ? JSON.stringify({ ...claims, sub: user, role: 'authenticated' }) : ''])
      await tx.exec(`set local role ${user ? 'authenticated' : 'anon'}`)
      return work(tx)
    })

  /** Inserts one row as the user and returns its id. The user_id is left for the database to fill in. */
  const insert = (user: string, table: string, values: Record<string, unknown>) =>
    as(user, async (tx) => {
      const columns = Object.keys(values)
      const { rows } = await tx.query<{ id: string }>(
        `insert into public.${table} (${columns.join()}) values (${columns.map((_, i) => `$${i + 1}`).join()}) returning id`,
        Object.values(values),
      )
      const id = rows[0]?.id
      if (!id) throw new Error(`No row inserted into ${table}`)
      return id
    })

  return { db, as, insert }
}

export type Database = Awaited<ReturnType<typeof createDatabase>>
