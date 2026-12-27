import { beforeAll, expect, it, vi } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { checkAccounts, checkSetup, schema, type Outcome, type Target } from '../live/checks'
import { PASSWORD } from './app'
import { createTestServer, type TestServer } from './server'

const URL_ = 'https://project.supabase.test'
const LOGINS = [
  { email: 'amina@example.test', password: PASSWORD },
  { email: 'rafi@example.test', password: PASSWORD },
] as [{ email: string; password: string }, { email: string; password: string }]
let server: TestServer
let amina: string
let settings: object
let target: Target

beforeAll(async () => {
  server = await createTestServer()
  amina = await server.addUser(LOGINS[0].email, PASSWORD, 'Amina')
  await server.addUser(LOGINS[1].email, PASSWORD, 'Rafi')
  const answer = (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init)
    return request.url.endsWith('/auth/v1/settings') ? Promise.resolve(Response.json(settings)) : server.handle(request)
  }
  target = { url: URL_, key: 'sb_publishable_test', fetch: answer, connect: () => Promise.resolve(createClient(URL_, 'sb_publishable_test', { global: { fetch: answer }, auth: { persistSession: false, autoRefreshToken: false } })) }
  vi.stubGlobal('fetch', answer)
}, 30_000)

async function outcomes(work: (report: (name: string, outcome: Outcome) => void) => Promise<unknown>) {
  const found: Record<string, Outcome> = {}
  await work((name, outcome) => (found[name] = outcome))
  return found
}
const not = (found: Record<string, Outcome>, outcome: Outcome) => Object.entries(found).filter(([, value]) => value !== outcome).map(([name]) => name)

it('passes a project that is set up as described, and leaves it as it was', async () => {
  settings = { external: { email: true, anonymous_users: false }, mailer_autoconfirm: false, disable_signup: false }
  await server.database.db.query(`update public.profiles set appearance = '{"theme":"warm"}' where user_id = $1`, [amina])
  expect(not(await outcomes((report) => checkSetup(target, report)), 'pass')).toEqual([])
  const found = await outcomes((report) => checkAccounts(target, LOGINS, report))
  expect(not(found, 'pass')).toEqual([])
  expect(Object.keys(found)).toHaveLength(44)
  expect((await server.database.db.query('select appearance, saved_themes from public.profiles where user_id = $1', [amina])).rows).toEqual([{ appearance: { theme: 'warm' }, saved_themes: [] }])
  expect(server.files.size).toBe(0)
})

it('covers every table and view of the database', async () => {
  const { rows } = await server.database.db.query<{ name: string }>("select table_name as name from information_schema.tables where table_schema = 'public'")
  const { tables, views } = schema()
  expect([...tables, ...views].sort()).toEqual(rows.map(({ name }) => name).sort())
})

it('notices unsafe settings, open tables and a missing migration', async () => {
  settings = { external: { email: true, anonymous_users: true }, mailer_autoconfirm: true, disable_signup: false }
  const { db } = server.database
  await db.exec('grant select on public.tasks to anon; alter table public.tasks disable row level security; alter table public.profiles drop column saved_themes; drop view public.study_history; drop function public.restore_backup')
  const { tables, views } = schema()
  expect(not(await outcomes((report) => checkSetup(target, report)), 'pass').sort()).toEqual(['Anonymous sign-in is off', 'New accounts must confirm their email', `All ${tables.length} tables and ${views.length} views exist`, 'The appearance migration is applied', 'The backup migration is applied', 'Visitors without an account can read none of them'].sort())
})
