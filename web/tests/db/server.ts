import type { Transaction } from '@electric-sql/pglite'
import { createFakeSupabase } from '../../src/test/fakeSupabase.ts'
import { createHandler } from '../../../supabase/functions/ai/handler.ts'
import { createDatabase } from './database.ts'

const name = (value: string) => `"${value.trim().replaceAll('"', '""')}"`
const text = (value: string) => `'${value.replaceAll("'", "''")}'`
const names = (list: string) => list.split(',').map(name).join()
const OPERATORS: Record<string, string> = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=', ilike: 'ilike' }
const NOT_FILTERS = ['select', 'order', 'limit', 'offset', 'on_conflict', 'columns']
/** Supabase returns at most this many rows at once unless a project changes it. */
const MAX_ROWS = 1000
/** Stands for the secret key, which only the server function has. */
const SECRET = 'sb_secret_test'

/** Arrays and objects are passed the way the data API passes them. */
const literal = (value: unknown) => (Array.isArray(value) ? `{${value.join()}}` : typeof value === 'object' ? JSON.stringify(value) : String(value))

function where(params: URLSearchParams) {
  const conditions = [...params]
    .filter(([key]) => !NOT_FILTERS.includes(key))
    .map(([column, filter]) => {
      const [, operator = '', value = ''] = /^(\w+)\.(.*)$/s.exec(filter) ?? []
      if (operator === 'is' && value === 'null') return `${name(column)} is null`
      if (operator === 'in') return `${name(column)} in (${value.slice(1, -1).split(',').map(text).join()})`
      const sql = OPERATORS[operator]
      if (!sql) throw new Error(`The test server does not support the filter ${column}=${filter}`)
      return `${name(column)} ${sql} ${text(value)}`
    })
  return conditions.length ? `where ${conditions.join(' and ')}` : ''
}

function paging(params: URLSearchParams) {
  const order = params.get('order')?.split(',').map((part) => {
    const [column = '', direction = 'asc'] = part.split('.')
    return `${name(column)} ${direction === 'desc' ? 'desc' : 'asc'}`
  })
  const limit = Math.min(Number(params.get('limit') ?? MAX_ROWS), MAX_ROWS)
  return `${order ? `order by ${order.join()}` : ''} limit ${limit} offset ${Number(params.get('offset') ?? 0)}`
}

async function run(tx: Transaction, method: string, url: URL, body: string, prefer: string): Promise<string> {
  const path = url.pathname.replace('/rest/v1/', '')
  const params = url.searchParams
  const json = async (sql: string, values: unknown[] = []) => (await tx.query<{ body: string }>(sql, values)).rows[0]?.body ?? 'null'
  if (path.startsWith('rpc/')) {
    const args = Object.entries(JSON.parse(body || '{}') as Record<string, unknown>).map(([key, value]) => `${name(key)} => ${value === null ? 'null' : text(literal(value))}`)
    const call = `public.${name(path.slice(4))}(${args.join()})`
    const { rows } = await tx.query<{ proretset: boolean }>('select proretset from pg_proc where proname = $1', [path.slice(4)])
    return json(rows[0]?.proretset ? `select coalesce(json_agg(r), '[]')::text as body from (select * from ${call} ${paging(params)}) r` : `select to_json(${call})::text as body`)
  }
  const table = `public.${name(path)}`
  const columns = names(params.get('select') ?? '*').replaceAll('"*"', '*')
  const wantsRows = prefer.includes('return=representation')
  const changed = (sql: string) =>
    wantsRows ? json(`with changed as (${sql} returning *) select coalesce(json_agg(r), '[]')::text as body from (select ${columns} from changed) r`, [body]) : tx.query(sql, [body]).then(() => '')

  if (method === 'GET') {
    return json(`select coalesce(json_agg(r), '[]')::text as body from (select ${columns} from ${table} ${where(params)} ${paging(params)}) r`)
  }
  if (method === 'DELETE') {
    if (wantsRows) return json(`with changed as (delete from ${table} ${where(params)} returning *) select coalesce(json_agg(r), '[]')::text as body from (select ${columns} from changed) r`)
    await tx.query(`delete from ${table} ${where(params)}`)
    return ''
  }
  const parsed: unknown = JSON.parse(body)
  const keys = Object.keys((Array.isArray(parsed) ? parsed[0] : parsed) as object).map(name)
  const source = Array.isArray(parsed) ? 'json_populate_recordset' : 'json_populate_record'
  const values = `select ${keys.join()} from ${source}(null::${table}, $1::json)`
  if (method === 'PATCH') return changed(`update ${table} set (${keys.join()}) = (${values}) ${where(params)}`)
  const conflict = prefer.includes('resolution=merge-duplicates')
    ? `on conflict (${names(params.get('on_conflict') ?? 'id')}) do update set ${keys.map((key) => `${key} = excluded.${key}`).join()}`
    : ''
  return changed(`insert into ${table} (${keys.join()}) ${values} ${conflict}`)
}

/**
 * Answers the real Supabase client from a real PostgreSQL with the real migrations and security rules.
 * Sign-in is imitated. Only the parts of the data API that LIFEORA uses are covered.
 */
export async function createTestServer() {
  const auth = createFakeSupabase()
  const database = await createDatabase()

  async function addUser(email: string, password: string, displayName: string) {
    const { id } = auth.add(email, password, true, displayName)
    await database.db.query('insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)', [id, email, { display_name: displayName }])
    return id
  }

  /** Private file storage: the bytes stay in memory, the access rules are the real ones. */
  const files = new Map<string, { bytes: ArrayBuffer; type: string }>()
  async function storage(request: Request, path: string, user: string | null, reply: (body: string | null, status: number) => Response) {
    const [bucket = '', ...rest] = path.split('/')
    const denied = () => reply('{"statusCode":"404","error":"not_found","message":"Object not found"}', 400)
    try {
      if (request.method === 'POST') {
        await database.as(user, (tx) => tx.query('insert into storage.objects (bucket_id, name) values ($1, $2)', [bucket, rest.join('/')]))
        files.set(path, { bytes: await request.arrayBuffer(), type: request.headers.get('content-type') ?? '' })
        return reply(JSON.stringify({ Key: path, Id: crypto.randomUUID() }), 200)
      }
      if (request.method === 'DELETE') {
        const { prefixes } = (await request.json()) as { prefixes: string[] }
        const { rows } = await database.as(user, (tx) => tx.query<{ name: string }>('delete from storage.objects where bucket_id = $1 and name = any ($2) returning name', [bucket, prefixes]))
        for (const { name: file } of rows) files.delete(`${bucket}/${file}`)
        return reply(JSON.stringify(rows), 200)
      }
      const { rows } = await database.as(user, (tx) => tx.query('select 1 from storage.objects where bucket_id = $1 and name = $2', [bucket, rest.join('/')]))
      const file = files.get(path)
      return rows.length && file ? new Response(file.bytes, { headers: { 'content-type': file.type } }) : denied()
    } catch (error) {
      if ((error as { code?: string }).code === '23505') return reply('{"statusCode":"409","error":"Duplicate","message":"The resource already exists"}', 400)
      return denied()
    }
  }

  /** The real server function "ai", with an imitation of Google. Undefined until a test installs it. */
  const ai: { gemini?: (request: Request) => Response | Promise<Response>; secrets: Record<string, string> } = { secrets: { GEMINI_API_KEY: 'gemini-test-key' } }
  const answerAi = createHandler({
    env: (name) => ({ SUPABASE_URL: 'https://project.supabase.test', SUPABASE_SECRET_KEYS: JSON.stringify({ default: SECRET }), ...ai.secrets })[name],
    fetch: async (input, init) => {
      const request = new Request(input, init)
      if (new URL(request.url).hostname === 'project.supabase.test') return handle(request)
      if (!ai.gemini) throw new Error('No imitation of Google is installed')
      return ai.gemini(request)
    },
  })

  async function handle(request: Request): Promise<Response> {
    const url = new URL(request.url)
    if (url.pathname === '/functions/v1/ai' && ai.gemini && !auth.state.offline) return answerAi(request)
    if (!/^\/(rest|storage)\/v1\//.test(url.pathname)) return auth.handle(request)
    if (auth.state.offline) throw new TypeError('Failed to fetch')
    const reply = (body: string | null, status: number) => new Response(body, { status, headers: { 'content-type': 'application/json' } })
    const claims = request.headers.get('authorization')?.split('.')[1]
    const token = claims ? (JSON.parse(Buffer.from(claims, 'base64url').toString()) as { sub: string } & Record<string, unknown>) : null
    const user = token?.sub ?? null
    if (url.pathname.startsWith('/storage/')) return storage(request, decodeURIComponent(url.pathname.replace('/storage/v1/object/', '')), user, reply)
    const body = await request.text()
    try {
      const work = (tx: Transaction) => run(tx, request.method, url, body, request.headers.get('prefer') ?? '')
      const asServer = request.headers.get('apikey') === SECRET && !token
      const result = asServer
        ? await database.db.transaction(async (tx) => {
            await tx.exec('set local role service_role')
            return work(tx)
          })
        : await database.as(user, work, token ?? {})
      // The sign-in service and the database are one in the real thing.
      if (url.pathname.endsWith('/rpc/delete_my_account')) auth.accounts.splice(0, Infinity, ...auth.accounts.filter((account) => account.id !== user))
      if (!result) return reply(null, 204)
      if (!request.headers.get('accept')?.includes('vnd.pgrst.object')) return reply(result, 200)
      const rows = JSON.parse(result) as unknown[]
      return rows.length === 1 ? reply(JSON.stringify(rows[0]), 200) : reply('{"code":"PGRST116","message":"Cannot coerce the result to a single JSON object"}', 406)
    } catch (error) {
      const { code, message } = error as { code?: string; message: string }
      if (!code) throw error
      return reply(JSON.stringify({ code, message, details: null, hint: null }), code === '23505' ? 409 : code === '42501' ? 403 : 400)
    }
  }
  return { handle, addUser, auth, database, files, ai }
}

export type TestServer = Awaited<ReturnType<typeof createTestServer>>
