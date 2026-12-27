// @vitest-environment node
import { expect, it } from 'vitest'
import { AiError, type AiRequest } from '../../../supabase/functions/ai/providers/provider.ts'
import { SERVICES } from '../../../supabase/functions/ai/providers/services.ts'
import { SERVICES as SHOWN } from '../../src/ai/services'

const ASK: AiRequest = { instructions: 'Rules', prompt: 'Hello', maxOutputTokens: 100 }
const PICTURE = { type: 'image/png' as const, base64: 'QUJD' }
const SCHEMA = { type: 'object', properties: { days: { type: 'integer' } }, required: ['days'], additionalProperties: false }
type Body = Record<string, unknown>

async function use(service: string, answer: unknown, status = 200, request = ASK) {
  let sent: { url: string; headers: Headers; body: Body } | undefined
  const { model, connect } = SERVICES[service] ?? {}
  if (!model || !connect) throw new Error(service)
  const result = await connect({
    key: 'the-key',
    model,
    fetch: async (input, init) => {
      const got = new Request(input, init)
      sent = { url: got.url, headers: got.headers, body: (await got.json()) as Body }
      return new Response(JSON.stringify(answer), { status })
    },
  })
    .generate(request)
    .catch((error: unknown) => {
      if (!(error instanceof AiError)) throw error
      return error
    })
  if (!sent) throw new Error('Nothing was sent')
  return { result, sent }
}

const openai = (parts: Body[], more: Body = {}) => ({ status: 'completed', output: [{ type: 'reasoning' }, { type: 'message', content: parts }], usage: { input_tokens: 7, output_tokens: 9 }, ...more })
const claude = (text: string, stop_reason = 'end_turn') => ({ content: text ? [{ type: 'text', text }] : [], stop_reason, usage: { input_tokens: 7, output_tokens: 9 } })
const deepseek = (content: string | null, finish_reason = 'stop') => ({ choices: [{ message: { content }, finish_reason }], usage: { prompt_tokens: 7, completion_tokens: 9 } })
const words = (text: string) => ({ type: 'output_text', text })

it('explains in the app every service the server knows', () => {
  expect(Object.keys(SHOWN)).toEqual(Object.keys(SERVICES))
})

it('asks ChatGPT', async () => {
  const { result, sent } = await use('chatgpt', openai([words(' Hi ')]))
  expect(result).toEqual({ text: 'Hi', cut: false, inputTokens: 7, outputTokens: 9 })
  expect(sent.url).toBe('https://api.openai.com/v1/responses')
  expect(sent.headers.get('authorization')).toBe('Bearer the-key')
  expect(sent.body).toEqual({ model: 'gpt-6-luna', instructions: 'Rules', input: 'Hello', max_output_tokens: 100, reasoning: { effort: 'none' }, store: false })
  const full = (await use('chatgpt', openai([words('{"days":2}')]), 200, { ...ASK, images: [PICTURE], schema: SCHEMA })).sent.body
  expect(full.input).toEqual([{ role: 'user', content: [{ type: 'input_text', text: 'Hello' }, { type: 'input_image', image_url: 'data:image/png;base64,QUJD' }] }])
  expect(full.text).toEqual({ format: { type: 'json_schema', name: 'answer', schema: SCHEMA, strict: true } })
})

it('asks Claude', async () => {
  const { result, sent } = await use('claude', claude(' Hi '))
  expect(result).toEqual({ text: 'Hi', cut: false, inputTokens: 7, outputTokens: 9 })
  expect(sent.url).toBe('https://api.anthropic.com/v1/messages')
  expect([sent.headers.get('x-api-key'), sent.headers.get('anthropic-version')]).toEqual(['the-key', '2026-10-21'])
  expect(sent.body).toEqual({ model: 'claude-haiku-5-5', system: 'Rules', messages: [{ role: 'user', content: [{ type: 'text', text: 'Hello' }] }], max_tokens: 100, thinking: { type: 'disabled' } })
  const full = (await use('claude', claude('{"days":2}'), 200, { ...ASK, images: [PICTURE], schema: SCHEMA })).sent.body
  expect(full.messages).toEqual([{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'QUJD' } }, { type: 'text', text: 'Hello' }] }])
  expect(full.output_config).toEqual({ format: { type: 'json_schema', schema: SCHEMA } })
})

it('asks DeepSeek', async () => {
  const { result, sent } = await use('deepseek', deepseek(' Hi '))
  expect(result).toEqual({ text: 'Hi', cut: false, inputTokens: 7, outputTokens: 9 })
  expect(sent.url).toBe('https://api.deepseek.com/chat/completions')
  expect(sent.headers.get('authorization')).toBe('Bearer the-key')
  expect(sent.body).toEqual({ model: 'deepseek-flash', messages: [{ role: 'system', content: 'Rules' }, { role: 'user', content: 'Hello' }], max_tokens: 100, thinking: { type: 'disabled' } })
  const full = (await use('deepseek', deepseek('{"days":2}'), 200, { ...ASK, images: [PICTURE], schema: SCHEMA })).sent.body
  const [rules, question] = full.messages as { content: unknown }[]
  expect(rules?.content).toContain(JSON.stringify(SCHEMA))
  expect(question?.content).toEqual([{ type: 'text', text: 'Hello' }, { type: 'image_url', image_url: { url: 'data:image/png;base64,QUJD' } }])
  expect(full.response_format).toEqual({ type: 'json_object' })
})

it.each([
  ['chatgpt', openai([words('Half')], { status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' } })],
  ['claude', claude('Half', 'max_tokens')],
  ['deepseek', deepseek('Half', 'length')],
])('says when %s was cut short', async (service, answer) => {
  expect((await use(service, answer)).result).toMatchObject({ text: 'Half', cut: true })
})

const failure = (more: Body) => ({ error: { message: 'You wrote: my secret', ...more } })
it.each([
  ['chatgpt', 200, openai([{ type: 'refusal', refusal: 'my secret' }]), 'blocked'],
  ['chatgpt', 200, openai([words('Half')], { status: 'incomplete', incomplete_details: { reason: 'content_filter' } }), 'blocked'],
  ['chatgpt', 400, failure({ code: 'invalid_prompt' }), 'blocked'],
  ['chatgpt', 429, failure({ code: 'credit_balance_exhausted' }), 'credit'],
  ['chatgpt', 429, failure({ code: null, type: 'insufficient_quota' }), 'credit'],
  ['chatgpt', 429, failure({ code: 'project_spend_limit_exceeded' }), 'credit'],
  ['chatgpt', 429, failure({ code: 'rate_limit_exceeded' }), 'busy'],
  ['chatgpt', 401, failure({ code: 'invalid_api_key' }), 'setup'],
  ['chatgpt', 200, openai([]), 'unavailable'],
  ['claude', 200, claude('', 'refusal'), 'blocked'],
  ['claude', 402, failure({ type: 'billing_error' }), 'credit'],
  ['claude', 429, failure({ type: 'rate_limit_error', details: { error_code: 'enforced_spend_limit_reached' } }), 'credit'],
  ['claude', 429, failure({ type: 'rate_limit_error' }), 'busy'],
  ['claude', 529, failure({ type: 'overloaded_error' }), 'busy'],
  ['claude', 500, failure({ type: 'timeout_error' }), 'timeout'],
  ['claude', 401, failure({ type: 'authentication_error' }), 'setup'],
  ['claude', 200, claude('Hm', 'tool_use'), 'unavailable'],
  ['deepseek', 200, deepseek('Half', 'content_filter'), 'blocked'],
  ['deepseek', 402, failure({ code: 'invalid_request_error' }), 'credit'],
  ['deepseek', 429, failure({}), 'busy'],
  ['deepseek', 401, null, 'setup'],
  ['deepseek', 500, 'my secret', 'unavailable'],
  ['deepseek', 200, deepseek(null), 'unavailable'],
])('%s: turns an answer with status %i into the right problem, without its words', async (service, status, answer, expected) => {
  const { result } = await use(service, answer, status)
  if (!(result instanceof AiError)) throw new Error('Expected an AiError')
  expect(result.problem).toBe(expected)
  expect(result.message).not.toMatch(/secret|the-key/)
})
