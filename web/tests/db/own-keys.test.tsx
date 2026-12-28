import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { forgetOwnKeys, keepOwnKey, readOwnKey } from '../../src/ai/ownKeys'
import { closeApps, openApp, PASSWORD, press } from './app'
import { createTestServer, type TestServer } from './server'

/** jsdom has no database of a browser. The real one is checked in Chrome. */
const kept = vi.hoisted(() => new Map<string, unknown>())
vi.mock('../../src/ai/keyStore', () => ({
  inStore: (_mode: string, work: (store: unknown) => unknown) =>
    Promise.resolve(
      work({
        put: (value: unknown, place: string) => void kept.set(place, value),
        get: (place: string) => kept.get(place),
        delete: (place: string) => void kept.delete(place),
      }),
    ),
}))

const GUEST = 'guest@example.test'
const KEY = 'my-own-secret-key-123456'
let server: TestServer
let guest = ''
/** What reached the imitation of the AI companies. */
let calls: { host: string; headers: string; body: string }[] = []
let logged: string[] = []

const sql = (text: string) => server.database.db.query<Record<string, unknown>>(text).then(({ rows }) => rows)
const gemini = (text: string) => Response.json({ status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text }] }] })
const answerWith = (answer: () => Response) => {
  server.ai.gemini = async (request) => {
    calls.push({ host: new URL(request.url).hostname, headers: JSON.stringify([...request.headers]), body: await request.text() })
    return answer()
  }
}

beforeAll(async () => {
  server = await createTestServer()
  guest = await server.addUser(GUEST, PASSWORD, 'Guest')
}, 60_000)
beforeEach(() => {
  calls = []
  logged = []
  kept.clear()
  localStorage.clear()
  vi.spyOn(console, 'error').mockImplementation((...parts) => void logged.push(parts.join(' ')))
  server.ai.secrets = { GEMINI_API_KEY: 'key-of-the-server', OPENAI_API_KEY: 'other-key-of-the-server' }
  answerWith(() => gemini('Hello'))
})
afterEach(closeApps)

async function send(body: unknown, method = 'POST') {
  const signIn = await server.handle(new Request('https://project.supabase.test/auth/v1/token?grant_type=password', { method: 'POST', body: JSON.stringify({ email: GUEST, password: PASSWORD }) }))
  const { access_token } = (await signIn.json()) as { access_token: string }
  const response = await server.handle(new Request('https://project.supabase.test/functions/v1/ai', { method, headers: { authorization: `Bearer ${access_token}` }, ...(method === 'POST' && { body: JSON.stringify(body) }) }))
  return { status: response.status, body: (await response.json()) as Record<string, unknown> }
}

it('answers anybody with their own key, without the key or the limits of the server', async () => {
  expect(await send({ feature: 'chat', prompt: 'Hi', service: 'gemini' })).toMatchObject({ status: 403 })
  const { status, body } = await send({ feature: 'chat', prompt: 'Hi', service: 'gemini', key: KEY })
  expect(status).toBe(200)
  expect(body).toEqual({ text: 'Hello', cut: false, service: 'gemini' })
  expect(calls).toHaveLength(1)
  expect(calls[0]?.headers).toContain(KEY)
  expect(calls[0]?.body).not.toContain(KEY)
  expect(JSON.stringify(calls)).not.toContain('of-the-server')
  // Nothing is written down.
  expect(await sql('select 1 from public.ai_usage')).toEqual([])
  expect(await sql('select 1 from private.ai_access')).toEqual([])
  expect(logged).toEqual([])
})

it('sends a key only to the company it belongs to', async () => {
  for (const [service, host] of Object.entries({ gemini: 'generativelanguage.googleapis.com', chatgpt: 'api.openai.com', claude: 'api.anthropic.com', deepseek: 'api.deepseek.com' })) {
    calls = []
    await send({ feature: 'chat', prompt: 'Hi', service, key: KEY })
    expect(calls.map((call) => call.host)).toEqual([host])
    expect(calls[0]?.headers).toContain(KEY)
  }
  calls = []
  // Without a named company, or as something that is no key, it goes nowhere.
  for (const body of [
    { key: KEY },
    { service: 'unknown', key: KEY },
    { service: 'gemini', key: '' },
    { service: 'gemini', key: 'short' },
    { service: 'gemini', key: `${KEY}\nx-other: 1` },
    { service: 'gemini', key: 5 },
    { service: 'gemini', key: 'x'.repeat(301) },
  ])
    expect(await send({ feature: 'chat', prompt: 'Hi', ...body })).toMatchObject({ status: 400, body: { error: 'invalid' } })
  expect(calls).toEqual([])
})

it('says what is wrong with a key, and never repeats it', async () => {
  // The first is what Google really answers, seen on 28 December 2026.
  const cases: [string, Response, string][] = [
    ['gemini', Response.json([{ error: { code: 400, message: `not valid: ${KEY}`, status: 'INVALID_ARGUMENT', details: [{ '@type': 'ErrorInfo', reason: 'API_KEY_INVALID' }, { locale: 'en-US' }] } }], { status: 400 }), 'own_refused'],
    ['chatgpt', Response.json({ error: { code: 'invalid_api_key', type: 'invalid_request_error', message: KEY } }, { status: 401 }), 'own_refused'],
    ['chatgpt', Response.json({ error: { code: 'insufficient_quota', message: KEY } }, { status: 429 }), 'own_credit'],
    ['gemini', Response.json({ error: { code: 'quota_exceeded', message: KEY } }, { status: 429 }), 'own_quota'],
    ['claude', Response.json({ type: 'error', error: { type: 'overloaded_error', message: KEY } }, { status: 529 }), 'busy'],
  ]
  for (const [service, response, error] of cases) {
    answerWith(() => response)
    const answer = await send({ feature: 'chat', prompt: 'Hi', service, key: KEY })
    expect(answer.body).toEqual({ error })
  }
  expect(logged).toHaveLength(5)
  expect(logged.join()).not.toContain(KEY)
})

it('can be turned off for the whole server', async () => {
  expect((await send(null, 'GET')).body).toMatchObject({ allowed: false, services: [], own: ['gemini', 'chatgpt', 'claude', 'deepseek'] })
  server.ai.secrets.AI_OWN_KEYS = 'off'
  expect((await send(null, 'GET')).body).toMatchObject({ own: [] })
  expect(await send({ feature: 'chat', prompt: 'Hi', service: 'gemini', key: KEY })).toMatchObject({ status: 403 })
  expect(calls).toEqual([])
})

it('leads from the settings to a saved key and a chat, and back', async () => {
  const { router } = await openApp(server, '/settings', GUEST)
  await userEvent.click(await screen.findByRole('link', { name: /^Your own AI keys/ }))
  const field = await screen.findByLabelText('Key for Gemini')
  expect(field).toHaveAttribute('type', 'password')
  await userEvent.type(field, 'two words of nothing')
  await press('Check and save key for Gemini')
  expect(await screen.findByText('Paste the whole key, without spaces.')).toBeInTheDocument()
  expect(calls).toEqual([])

  // A refused key is not kept.
  answerWith(() => Response.json([{ error: { code: 400, details: [{ reason: 'API_KEY_INVALID' }] } }], { status: 400 }))
  await userEvent.clear(field)
  await userEvent.type(field, ` ${KEY} `)
  await press('Check and save key for Gemini')
  expect(await screen.findByRole('alert')).toHaveTextContent('does not accept your key')
  expect(kept.size).toBe(0)

  answerWith(() => gemini('OK'))
  await press('Check and save key for Gemini')
  expect(await screen.findByText('Your key is saved on this device.')).toBeInTheDocument()
  expect(await readOwnKey(guest, 'gemini')).toBe(KEY)
  expect(document.body.innerHTML).not.toContain(KEY)
  expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain(KEY)

  await userEvent.click(screen.getByRole('link', { name: 'Open AI Assistant' }))
  await userEvent.click(await screen.findByRole('checkbox', { name: /18 or older/ }))
  await press('Start')
  expect(await screen.findByRole('link', { name: 'Your own key' })).toBeInTheDocument()
  expect(screen.queryByText(/left today/)).toBeNull()
  answerWith(() => gemini('An answer'))
  calls = []
  await userEvent.type(screen.getByLabelText('Your message'), 'Plan my day')
  await press('Send')
  expect(await screen.findByText('An answer')).toBeInTheDocument()
  expect(calls[0]?.headers).toContain(KEY)
  answerWith(() => gemini('{"tasks":[{"title":"Read","due_on":"","priority":"normal"}],"study_plans":[]}'))
  await press('Make tasks and study plans')
  expect(await screen.findByRole('button', { name: 'Add 1 entry' })).toBeInTheDocument()

  await act(() => router.navigate('/settings/ai-keys'))
  await press('Remove key for Gemini')
  expect(await screen.findByLabelText('Key for Gemini')).toBeInTheDocument()
  expect(kept.size).toBe(0)
  await act(() => router.navigate('/assistant'))
  expect(await screen.findByRole('link', { name: 'Add a key' })).toBeInTheDocument()
})

it('keeps a right key although its account has no credit', async () => {
  answerWith(() => Response.json({ error: { code: 'insufficient_quota' } }, { status: 429 }))
  await openApp(server, '/settings/ai-keys', GUEST)
  await userEvent.type(await screen.findByLabelText('Key for ChatGPT'), KEY)
  await press('Check and save key for ChatGPT')
  expect(await screen.findByText(/has no credit left/)).toBeInTheDocument()
  expect(await readOwnKey(guest, 'chatgpt')).toBe(KEY)
})

it('keeps the keys of two people apart, encrypted, and forgets them all together', async () => {
  await keepOwnKey('a', 'gemini', KEY)
  await keepOwnKey('a', 'claude', KEY)
  await keepOwnKey('b', 'gemini', 'another-key-of-somebody')
  expect(await readOwnKey('b', 'claude')).toBeUndefined()
  const { lock, hidden } = kept.get('a:gemini') as { lock: CryptoKey; hidden: ArrayBuffer }
  expect(lock.extractable).toBe(false)
  expect(new TextDecoder().decode(hidden)).not.toContain('secret')
  await forgetOwnKeys('a')
  await waitFor(() => expect([...kept.keys()]).toEqual(['b:gemini']))
})
