import { createFakeSupabase } from '../../src/test/fakeSupabase.ts'
import { createHandler } from '../../../supabase/functions/ai/handler.ts'
import { answer, type Db } from '../../src/offline/postgrest.ts'
import { createDatabase } from './database.ts'

/** Stands for the secret key, which only the server function has. */
const SECRET = 'sb_secret_test'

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
    const asServer = request.headers.get('apikey') === SECRET && !token
    const ask = { method: request.method, url: request.url, body, prefer: request.headers.get('prefer') ?? '', accept: request.headers.get('accept') ?? '' }
    const result = await answer(ask, (work) =>
      asServer
        ? database.db.transaction(async (tx) => {
            await tx.exec('set local role service_role')
            return work(tx as Db)
          })
        : database.as(user, (tx) => work(tx as Db), token ?? {}),
    )
    // The sign-in service and the database are one in the real thing.
    if (result.status < 300 && url.pathname.endsWith('/rpc/delete_my_account')) auth.accounts.splice(0, Infinity, ...auth.accounts.filter((account) => account.id !== user))
    return reply(result.body, result.status)
  }
  return { handle, addUser, auth, database, files, ai }
}

export type TestServer = Awaited<ReturnType<typeof createTestServer>>
