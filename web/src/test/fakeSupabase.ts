/** A small in-memory stand-in for Supabase's web API, used by tests only. */
interface Account {
  id: string
  email: string
  password: string
  confirmed: boolean
  profile: Record<string, unknown>
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const failure = (code: string, status = 400) => json({ code, error_code: code, msg: `internal detail: ${code}` }, status)
const encode = (value: object) => btoa(JSON.stringify(value)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_')

export function createFakeSupabase() {
  const accounts: Account[] = []
  const codes = new Map<string, { account: Account; challenge: string }>()
  const requests: { method: string; path: string; body: Record<string, unknown> }[] = []
  const state = { offline: false, failProfiles: false }

  const add = (email: string, password: string, confirmed = true, name: string | null = null) => {
    const account = {
      id: `00000000-0000-4000-8000-${String(accounts.length + 1).padStart(12, '0')}`,
      email,
      password,
      confirmed,
      profile: { display_name: name, currency: 'BDT', timezone: 'UTC', week_starts_on: 0 },
    }
    accounts.push(account)
    return account
  }
  const user = ({ id, email }: Account) => ({ id, email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' })
  const session = (account: Account) => {
    const expires_at = Math.floor(Date.now() / 1000) + 3600
    const access_token = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: account.id, exp: expires_at, role: 'authenticated', amr: [{ method: 'password', timestamp: Math.floor(Date.now() / 1000) }] })}.c2ln`
    return { access_token, refresh_token: `refresh ${account.id}`, token_type: 'bearer', expires_in: 3600, expires_at, user: user(account) }
  }
  const signedIn = (request: Request) => {
    const payload = request.headers.get('authorization')?.split('.')[1]
    if (!payload) return undefined
    const { sub } = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')))
    return accounts.find((account) => account.id === sub)
  }

  async function handle(request: Request): Promise<Response> {
    if (state.offline) throw new TypeError('Failed to fetch')
    const url = new URL(request.url)
    const text = await request.text()
    const body = text ? JSON.parse(text) : {}
    requests.push({ method: request.method, path: url.pathname + url.search, body })
    const find = () => accounts.find((account) => account.email === body.email)

    switch (`${request.method} ${url.pathname}`) {
      case 'POST /auth/v1/signup': {
        const account = find() ?? add(body.email, body.password, false, body.data?.display_name || null)
        codes.set('confirm', { account, challenge: body.code_challenge })
        return json(user(account))
      }
      case 'POST /auth/v1/token': {
        if (url.searchParams.get('grant_type') === 'pkce') {
          const code = codes.get(body.auth_code)
          codes.delete(body.auth_code)
          const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body.code_verifier)))
          const challenge = btoa(String.fromCharCode(...digest))
            .replace(/=/g, '')
            .replace(/\+/g, '-')
            .replace(/\//g, '_')
          if (!code || ![challenge, body.code_verifier].includes(code.challenge)) return failure('bad_code_verifier')
          code.account.confirmed = true
          return json(session(code.account))
        }
        if (url.searchParams.get('grant_type') === 'refresh_token') {
          const owner = accounts.find((account) => `refresh ${account.id}` === body.refresh_token)
          return owner ? json(session(owner)) : failure('refresh_token_not_found')
        }
        const account = find()
        if (!account || account.password !== body.password) return failure('invalid_credentials')
        return account.confirmed ? json(session(account)) : failure('email_not_confirmed')
      }
      case 'POST /auth/v1/recover': {
        const account = find()
        if (account) codes.set('recover', { account, challenge: body.code_challenge })
        return json({})
      }
      case 'POST /auth/v1/resend':
        return json({})
      case 'POST /auth/v1/verify': {
        // The code in the email belongs to one address and one purpose, and works once.
        const kind = body.type === 'recovery' ? 'recover' : 'confirm'
        const sent = codes.get(kind)
        if (!sent || sent.account.email !== body.email || body.token !== (kind === 'recover' ? '87654321' : '12345678')) return failure('otp_expired', 403)
        codes.delete(kind)
        sent.account.confirmed = true
        return json(session(sent.account))
      }
      case 'POST /auth/v1/logout':
        return new Response(null, { status: 204 })
      case 'GET /auth/v1/user':
      case 'PUT /auth/v1/user': {
        const account = signedIn(request)
        if (!account) return failure('session_not_found', 401)
        if (body.password === account.password) return failure('same_password', 422)
        if (body.password) account.password = body.password
        return json(user(account))
      }
      case 'GET /rest/v1/profiles':
      case 'PATCH /rest/v1/profiles': {
        const account = signedIn(request)
        if (state.failProfiles) return json({ code: '500', message: 'internal detail' }, 400)
        if (!account || url.searchParams.get('user_id') !== `eq.${account.id}`) return json({ code: 'PGRST116', message: 'no rows' }, 406)
        Object.assign(account.profile, body)
        return json(account.profile)
      }
    }
    return json({ message: 'not found' }, 404)
  }

  return { add, handle, requests, state, accounts, codes }
}
