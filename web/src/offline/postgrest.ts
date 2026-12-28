/** The little that is needed of a PostgreSQL connection. */
export interface Db {
  query: <T>(sql: string, values?: unknown[]) => Promise<{ rows: T[] }>
}
export interface Ask {
  method: string
  /** With the address of the server in front. */
  url: string
  body: string
  prefer: string
  accept: string
}
export interface Reply {
  status: number
  body: string | null
}

const name = (value: string) => `"${value.trim().replaceAll('"', '""')}"`
const text = (value: string) => `'${value.replaceAll("'", "''")}'`
const names = (list: string) => list.split(',').map(name).join()
const OPERATORS: Record<string, string> = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=', ilike: 'ilike' }
const NOT_FILTERS = ['select', 'order', 'limit', 'offset', 'on_conflict', 'columns']
/** Supabase returns at most this many rows at once unless a project changes it. */
const MAX_ROWS = 1000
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
      if (!sql) throw new Error(`LIFEORA’s own database does not support the filter ${column}=${filter}`)
      return `${name(column)} ${sql} ${text(value)}`
    })
  return conditions.length ? `where ${conditions.join(' and ')}` : ''
}

function paging(params: URLSearchParams) {
  const order = params
    .get('order')
    ?.split(',')
    .map((part) => {
      const [column = '', direction = 'asc'] = part.split('.')
      return `${name(column)} ${direction === 'desc' ? 'desc' : 'asc'}`
    })
  const limit = Math.min(Number(params.get('limit') ?? MAX_ROWS), MAX_ROWS)
  return `${order ? `order by ${order.join()}` : ''} limit ${limit} offset ${Number(params.get('offset') ?? 0)}`
}

async function run(tx: Db, method: string, url: URL, body: string, prefer: string): Promise<string> {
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
  const changed = (sql: string) => (wantsRows ? json(`with changed as (${sql} returning *) select coalesce(json_agg(r), '[]')::text as body from (select ${columns} from changed) r`, [body]) : tx.query(sql, [body]).then(() => ''))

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
  const conflict = prefer.includes('resolution=merge-duplicates') ? `on conflict (${names(params.get('on_conflict') ?? 'id')}) do update set ${keys.map((key) => `${key} = excluded.${key}`).join()}` : ''
  return changed(`insert into ${table} (${keys.join()}) ${values} ${conflict}`)
}

/**
 * Answers a request of the Supabase library from a PostgreSQL database, the way the data API of Supabase does.
 * Only the parts that LIFEORA uses are covered. `within` opens the transaction and decides whose rights count.
 */
export async function answer(ask: Ask, within: (work: (tx: Db) => Promise<string>) => Promise<string>): Promise<Reply> {
  try {
    const result = await within((tx) => run(tx, ask.method, new URL(ask.url), ask.body, ask.prefer))
    if (!result) return { status: 204, body: null }
    if (!ask.accept.includes('vnd.pgrst.object')) return { status: 200, body: result }
    const rows = JSON.parse(result) as unknown[]
    return rows.length === 1 ? { status: 200, body: JSON.stringify(rows[0]) } : { status: 406, body: '{"code":"PGRST116","message":"Cannot coerce the result to a single JSON object"}' }
  } catch (error) {
    const { code, message } = error as { code?: string; message: string }
    if (!code) throw error
    return { status: code === '23505' ? 409 : code === '42501' ? 403 : 400, body: JSON.stringify({ code, message, details: null, hint: null }) }
  }
}
