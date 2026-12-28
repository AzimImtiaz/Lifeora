import { answer, type Ask, type Db, type Reply } from './postgrest.ts'

export type Row = Record<string, unknown>
/** One change to one row, in the order it was made. */
export interface Change {
  table: string
  op: 'INSERT' | 'UPDATE' | 'DELETE'
  old: Row | null
  new: Row | null
}
interface Database extends Db {
  exec: (sql: string) => Promise<unknown>
  transaction: <T>(work: (tx: Db & { exec: (sql: string) => Promise<unknown> }) => Promise<T>) => Promise<T>
}

/** The column that names a row. */
export const keyOf = (table: string) => (table === 'profiles' ? 'user_id' : 'id')
const name = (value: string) => `"${value.replaceAll('"', '""')}"`

/**
 * Writes down what a person's own request changes. What the database adds by itself, such as the income that belongs
 * to a payment or the parts that go with their whole, is left out: the server adds the same when it gets the change.
 */
const CAPTURE = `
  create schema offline;
  create table offline.changes (seq bigserial primary key, tab text not null, op text not null, old jsonb, new jsonb);
  create function offline.capture() returns trigger language plpgsql security definer set search_path = '' as $$
  begin
    if pg_trigger_depth() > 1 or current_setting('offline.quiet', true) = 'on' then return null; end if;
    insert into offline.changes (tab, op, old, new) values (tg_table_name, tg_op,
      case when tg_op <> 'INSERT' then to_jsonb(old) end, case when tg_op <> 'DELETE' then to_jsonb(new) end);
    return null;
  end $$;
  do $$ declare t record; begin
    for t in select c.table_name from information_schema.columns c join pg_tables p on p.schemaname = 'public' and p.tablename = c.table_name
      where c.table_schema = 'public' and c.column_name = 'user_id' and c.table_name <> 'ai_usage'
    loop
      execute format('create trigger zz_offline after insert or update or delete on public.%I for each row execute function offline.capture()', t.table_name);
    end loop;
  end $$;
`

/** LIFEORA's database on this device: the same tables, rules and reports as on the server, for one person. */
export async function createEngine(db: Database, userId: string, claims: Row = {}) {
  await db.query('insert into auth.users (id) values ($1) on conflict do nothing', [userId])
  await db.query('delete from public.profiles where user_id = $1', [userId])
  // From here on, changes are the person's own.
  await db.exec(CAPTURE)
  const { rows: found } = await db.query<{ t: string; c: string }>(`select table_name t, column_name c from information_schema.columns where table_schema = 'public' and is_generated = 'NEVER'`)
  const known = Map.groupBy(found, (one) => one.t)
  /** A server with a newer or older database may have other columns. */
  const columns = (table: string, row: Row) => Object.keys(row).filter((column) => known.get(table)?.some((one) => one.c === column))
  const person = JSON.stringify({ ...claims, sub: userId, role: 'authenticated' })

  return {
    /** Fills the empty tables with the copy. It was checked by the server, so no rule runs again. */
    async load(tables: Record<string, Row[]>) {
      await db.exec('set session_replication_role = replica')
      try {
        for (const [table, rows] of Object.entries(tables)) {
          const list = rows[0] && columns(table, rows[0]).map(name).join()
          if (list) await db.query(`insert into public.${name(table)} (${list}) select ${list} from json_populate_recordset(null::public.${name(table)}, $1::json) on conflict do nothing`, [JSON.stringify(rows)])
        }
      } finally {
        await db.exec('set session_replication_role = origin')
      }
    },

    /** Repeats changes that were made before and are not in the copy yet. One that no longer fits is left for the server to judge. */
    async repeat(changes: Change[]) {
      for (const { table, op, old, new: next } of changes) {
        const target = `public.${name(table)}`
        const key = name(keyOf(table))
        try {
          await db.transaction(async (tx) => {
            await tx.query(`select set_config('offline.quiet', 'on', true), set_config('request.jwt.claims', $1, true)`, [person])
            if (op === 'DELETE') return tx.query(`delete from ${target} where ${key} = $1`, [old?.[keyOf(table)]])
            const row = next ?? {}
            const list = columns(table, row)
              .filter((column) => op === 'INSERT' || JSON.stringify(row[column]) !== JSON.stringify(old?.[column]))
              .map(name)
              .join()
            if (!list) return
            const values = `select ${list} from json_populate_record(null::${target}, $1::json)`
            if (op === 'INSERT') return tx.query(`insert into ${target} (${list}) ${values} on conflict do nothing`, [JSON.stringify(row)])
            return tx.query(`update ${target} set (${list}) = (${values}) where ${key} = $2`, [JSON.stringify(row), row[keyOf(table)]])
          })
        } catch (error) {
          if (!(error as { code?: string }).code) throw error
        }
      }
    },

    /** Answers one request with the rights of this person, and tells what it changed. */
    async ask(request: Ask): Promise<Reply & { changes: Change[] }> {
      let changes: Change[] = []
      const reply = await answer(request, (work) =>
        db.transaction(async (tx) => {
          await tx.query(`select set_config('request.jwt.claims', $1, true)`, [person])
          await tx.exec('set local role authenticated')
          const result = await work(tx)
          await tx.exec('reset role')
          const { rows } = await tx.query<{ tab: string; op: Change['op']; old: Row | null; new: Row | null }>('with gone as (delete from offline.changes returning *) select tab, op, old, new from gone order by seq')
          changes = rows.map(({ tab, ...row }) => ({ table: tab, op: row.op, old: row.old, new: row.new }))
          return result
        }),
      )
      return { ...reply, changes: reply.status < 300 ? changes : [] }
    },
  }
}
export type Engine = Awaited<ReturnType<typeof createEngine>>
