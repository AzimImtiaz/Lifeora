import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { PGlite, type Transaction } from '@electric-sql/pglite'

const MIGRATIONS = resolve(import.meta.dirname, '../../../supabase/migrations')

export const ALICE = '00000000-0000-4000-8000-00000000000a'
export const BOB = '00000000-0000-4000-8000-00000000000b'

/**
 * The parts of Supabase the migrations rely on. The default privileges are deliberately wide open,
 * as they are on many Supabase projects, so the tests show that the migrations lock things down.
 */
const SUPABASE = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb);
  create function auth.uid() returns uuid language sql stable as
    $$ select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
  -- Supabase Storage keeps a row here for every file and checks its policies before each request.
  create schema storage;
  create table storage.buckets (id text primary key, name text not null, public boolean default false, file_size_limit bigint);
  create table storage.objects (
    id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets (id), name text, unique (bucket_id, name)
  );
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language sql immutable as
    $$ select (string_to_array(name, '/'))[1:cardinality(string_to_array(name, '/')) - 1] $$;
  grant usage on schema storage to anon, authenticated, service_role;
  grant all on storage.buckets, storage.objects to anon, authenticated, service_role;
  grant usage on schema auth, public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`

/** `before` runs SQL just before the migration with that name, to check that it keeps existing data. */
export async function createDatabase(before: Record<string, string> = {}) {
  const db = new PGlite()
  await db.exec(SUPABASE)
  // Exists before the migrations run, like an account created while setting up the project.
  await db.query(`insert into auth.users (id, email) values ($1, 'alice@example.test')`, [ALICE])
  for (const file of readdirSync(MIGRATIONS).sort()) {
    try {
      await db.exec(before[file] ?? '')
      await db.exec(readFileSync(resolve(MIGRATIONS, file), 'utf8'))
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
