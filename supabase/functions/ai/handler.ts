import { FEATURES, type Feature } from './features.ts'
import { AiError, type AiProblem } from './providers/provider.ts'
import { SERVICES } from './providers/services.ts'

/** In bytes. Enough for the longest prompt in any language. */
const MAX_BODY = 60_000
/** In characters. Older messages are left out first. */
const MAX_EARLIER = 8000
const MAX_ENTRIES = 4000

interface Surroundings {
  env: (name: string) => string | undefined
  fetch: typeof globalThis.fetch
}
interface Allowance {
  allowed: boolean
  per_day: number
  remaining: number
  resets_at: string
  refused?: 'no_access' | 'too_fast' | 'daily_limit' | 'everyone_limit'
  request?: string
}

// Any page may ask, because an answer needs the sign-in token, which other pages do not have.
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info, x-supabase-api-version',
}
const STATUS = { not_signed_in: 401, no_access: 403, invalid: 400, too_long: 413, too_fast: 429, daily_limit: 429, everyone_limit: 429, not_set_up: 503, blocked: 422, quota: 429, credit: 503, busy: 503, setup: 503, timeout: 504, unavailable: 502, failed: 500, wrong_method: 405, own_refused: 422, own_credit: 422, own_quota: 429 }
type Code = keyof typeof STATUS

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json', 'cache-control': 'no-store' } })
const refuse = (code: Code, extra?: Partial<Allowance>) => reply({ error: code, ...extra }, STATUS[code])
/** With a person's own key, only that person can solve these. */
const OWN: Partial<Record<AiProblem, Code>> = { setup: 'own_refused', credit: 'own_credit', quota: 'own_quota' }
const allowanceOf = ({ allowed, per_day, remaining, resets_at }: Allowance) => ({ allowed, per_day, remaining, resets_at })

/** Its message is for the server's log and holds nothing private. Messages of other errors can quote what they were reading. */
class ServerError extends Error {}
const describe = (error: unknown) => (error instanceof AiError || error instanceof ServerError ? error.message : error instanceof Error ? error.name : 'unknown error')

// Invisible control characters can hide text from the person who pasted it.
const clean = (text: string) => text.replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, (character) => ('\n\t'.includes(character) ? character : '')).trim()

/** Puts the parts of a conversation into one text, the same for every service. Undefined when something is not as expected. */
function conversation(feature: Feature, prompt: string, earlier: unknown, entries: unknown): string | undefined {
  if (earlier === undefined && entries === undefined) return prompt
  if (!feature.conversation || !(earlier === undefined || Array.isArray(earlier)) || !(entries === undefined || typeof entries === 'string')) return undefined
  if ((entries?.length ?? 0) > MAX_ENTRIES) return undefined
  const lines: string[] = []
  let size = 0
  for (const message of ((earlier ?? []) as unknown[]).toReversed()) {
    const { from, text } = (message ?? {}) as { from?: unknown; text?: unknown }
    if ((from !== 'person' && from !== 'assistant') || typeof text !== 'string') return undefined
    size += text.length
    if (size > MAX_EARLIER) break
    lines.unshift(`${from === 'person' ? 'Person' : 'Assistant'}: ${clean(text)}`)
  }
  return [entries && `ENTRIES\n${clean(entries)}`, lines.length > 0 && `EARLIER\n${lines.join('\n')}`, `NEWEST MESSAGE\n${prompt}`].filter(Boolean).join('\n\n')
}

/** The current kind of secret key comes as a list, the older kind on its own. */
function secretKey(env: Surroundings['env']) {
  const list = env('SUPABASE_SECRET_KEYS')
  if (list) {
    const keys = JSON.parse(list) as Record<string, string>
    const key = keys.default ?? Object.values(keys)[0]
    if (key) return key
  }
  return env('SUPABASE_SERVICE_ROLE_KEY')
}

export function createHandler({ env, fetch }: Surroundings) {
  /** Calls one of the database functions that only the server may use. */
  async function database(name: string, values: Record<string, unknown>): Promise<unknown> {
    const key = secretKey(env) ?? ''
    const response = await fetch(`${env('SUPABASE_URL')}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: { apikey: key, 'content-type': 'application/json', ...(!key.startsWith('sb_') && { authorization: `Bearer ${key}` }) },
      body: JSON.stringify(values),
    })
    if (!response.ok) throw new ServerError(`${name} answered ${response.status}`)
    return response.status === 204 ? null : response.json()
  }

  /** The sign-in service itself says whose token this is, so a forged, expired or signed-out one gets nowhere. */
  async function whoAsks(request: Request) {
    const authorization = request.headers.get('authorization') ?? ''
    if (!/^Bearer \S+$/i.test(authorization)) return undefined
    const response = await fetch(`${env('SUPABASE_URL')}/auth/v1/user`, { headers: { apikey: secretKey(env) ?? '', authorization } })
    if (response.status >= 500) throw new ServerError(`sign-in service answered ${response.status}`)
    if (!response.ok) return undefined
    const { id } = (await response.json()) as { id?: unknown }
    return typeof id === 'string' && id ? id : undefined
  }

  const keyOf = (service: string) => env(SERVICES[service]?.secret ?? '')?.trim()
  const offered = () => Object.keys(SERVICES).filter(keyOf)
  /** People may bring their own key, unless the owner of the server turns that off. */
  const ownKeys = () => env('AI_OWN_KEYS')?.trim() !== 'off'
  function connect(service: string | undefined, own?: string) {
    const { model, connect } = SERVICES[service ?? ''] ?? {}
    const key = own ?? (service && keyOf(service))
    return model && connect && key ? connect({ key, model, fetch }) : undefined
  }

  async function readQuestion(request: Request) {
    if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY) return 'too_long'
    const text = await request.text()
    if (text.length > MAX_BODY) return 'too_long'
    let body: unknown
    try {
      body = JSON.parse(text)
    } catch {
      return 'invalid'
    }
    if (typeof body !== 'object' || body === null || Object.keys(body).some((name) => !['feature', 'prompt', 'service', 'earlier', 'entries', 'key'].includes(name))) return 'invalid'
    const { feature: name, prompt: raw, service, earlier, entries, key } = body as Record<string, unknown>
    if (typeof name !== 'string' || !Object.hasOwn(FEATURES, name) || typeof raw !== 'string') return 'invalid'
    if (service !== undefined && !(typeof service === 'string' && Object.hasOwn(SERVICES, service))) return 'invalid'
    // A key belongs to one company, so the service has to be named. It must never reach another one.
    if (key !== undefined && !(service && typeof key === 'string' && /^[\x21-\x7e]{16,300}$/.test(key))) return 'invalid'
    const prompt = clean(raw)
    const feature = FEATURES[name]
    if (!prompt || !feature) return 'invalid'
    if (prompt.length > feature.maxPrompt) return 'too_long'
    const whole = conversation(feature, prompt, earlier, entries)
    if (whole === undefined) return 'invalid'
    return { name, feature, prompt: whole, chosen: service ?? offered()[0], own: key as string | undefined }
  }

  async function answer(request: Request): Promise<Response> {
    if (!['GET', 'POST'].includes(request.method)) return refuse('wrong_method')
    const person = await whoAsks(request)
    if (!person) return refuse('not_signed_in')
    if (request.method === 'GET') {
      const status = (await database('ai_status', { person })) as Allowance
      return reply({ ...allowanceOf(status), services: status.allowed ? offered() : [], own: ownKeys() ? Object.keys(SERVICES) : [] })
    }

    const question = await readQuestion(request)
    if (typeof question === 'string') return refuse(question)
    const { name, feature, prompt, chosen, own } = question
    const service = connect(chosen, own)
    if (!service) return refuse('not_set_up')
    const wanted = { instructions: feature.instructions, prompt, schema: feature.schema, maxOutputTokens: feature.maxOutputTokens }
    if (own) {
      if (!ownKeys()) return refuse('no_access')
      // Paid by the person, so it needs no access and counts for no limit. The key is used for this request only: never saved, never logged.
      try {
        const { text, cut } = await service.generate(wanted)
        return reply({ text, cut, service: chosen })
      } catch (error) {
        const problem = error instanceof AiError ? error.problem : 'failed'
        console.error('ai, own key:', describe(error))
        return refuse(OWN[problem as AiProblem] ?? problem)
      }
    }
    const reserved = (await database('reserve_ai_request', { person, for_feature: name })) as Allowance
    if (reserved.refused) return refuse(reserved.refused, allowanceOf(reserved))
    const finish = (outcome: string, inputTokens = 0, outputTokens = 0) =>
      database('finish_ai_request', { request: reserved.request, outcome, used_provider: service.name, used_model: service.model, tokens_in: inputTokens, tokens_out: outputTokens })
        // The count is already made; losing its details is no reason to lose the answer.
        .catch(() => console.error('ai: usage details not saved'))
    try {
      const { text, cut, inputTokens, outputTokens } = await service.generate(wanted)
      await finish('done', inputTokens, outputTokens)
      return reply({ text, cut, service: chosen, ...allowanceOf(reserved) })
    } catch (error) {
      const problem = error instanceof AiError ? error.problem : 'failed'
      console.error('ai:', describe(error))
      await finish(problem === 'blocked' ? 'blocked' : 'failed')
      return refuse(problem)
    }
  }

  return async (request: Request): Promise<Response> => {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
    try {
      return await answer(request)
    } catch (error) {
      console.error('ai:', describe(error))
      return refuse('failed')
    }
  }
}
