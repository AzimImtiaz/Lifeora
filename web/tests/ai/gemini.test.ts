// @vitest-environment node
import { expect, it } from 'vitest'
import { createGemini } from '../../../supabase/functions/ai/providers/gemini.ts'
import { AiError } from '../../../supabase/functions/ai/providers/provider.ts'

const ASK = { instructions: 'Rules', prompt: 'Hello', maxOutputTokens: 100 }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const good = (text: string, status = 'completed') => ({
  status,
  steps: [{ type: 'thought', signature: 'x' }, { type: 'model_output', content: [{ type: 'text', text }] }],
  usage: { total_input_tokens: 7, total_output_tokens: 20, total_thought_tokens: 5 },
})

function gemini(answer: () => Response | Promise<Response>) {
  const sent: { url: string; headers: Headers; body: Record<string, unknown> }[] = []
  const provider = createGemini({
    key: 'the-key',
    model: 'some-model',
    fetch: async (input, init) => {
      const request = new Request(input, init)
      sent.push({ url: request.url, headers: request.headers, body: (await request.json()) as Record<string, unknown> })
      return answer()
    },
  })
  return { provider, sent }
}
const problem = async (answer: () => Response | Promise<Response>) => {
  const error: unknown = await gemini(answer).provider.generate(ASK).catch((thrown: unknown) => thrown)
  if (!(error instanceof AiError)) throw new Error('Expected an AiError')
  return error
}

it('keeps the rules apart from the text, asks Google not to store it, and sends the key only in a header', async () => {
  const { provider, sent } = gemini(() => json(good(' Hi there ')))
  expect(await provider.generate(ASK)).toEqual({ text: 'Hi there', cut: false, inputTokens: 7, outputTokens: 25 })
  expect(sent).toHaveLength(1)
  expect(sent[0]?.body).toEqual({ model: 'some-model', system_instruction: 'Rules', input: 'Hello', generation_config: { max_output_tokens: 100, thinking_level: 'minimal' }, store: false })
  expect(sent[0]?.headers.get('x-goog-api-key')).toBe('the-key')
  expect(sent[0]?.url).toBe('https://generativelanguage.googleapis.com/v1beta/interactions')
})

it('is ready for pictures and for structured answers', async () => {
  const { provider, sent } = gemini(() => json(good('{"days":2}')))
  const schema = { type: 'object', properties: { days: { type: 'integer' } } }
  await provider.generate({ ...ASK, images: [{ type: 'image/jpeg', base64: 'QUJD' }], schema })
  expect(sent[0]?.body.input).toEqual([{ type: 'text', text: 'Hello' }, { type: 'image', mime_type: 'image/jpeg', data: 'QUJD' }])
  expect(sent[0]?.body.response_format).toEqual({ type: 'text', mime_type: 'application/json', schema })
})

it('says when an answer was cut short', async () => {
  expect(await gemini(() => json(good('Half', 'incomplete'))).provider.generate(ASK)).toMatchObject({ text: 'Half', cut: true })
})

it.each([
  [400, 'safety', 'blocked'],
  [400, 'prohibited_content', 'blocked'],
  [429, 'quota_exceeded', 'quota'],
  [429, 'rate_limit_exceeded', 'busy'],
  [401, 'authentication', 'setup'],
  [402, 'payment_required', 'setup'],
  [403, 'permission_denied', 'setup'],
  [404, 'model_not_found', 'setup'],
  [500, 'api_error', 'unavailable'],
  [503, 'service_unavailable', 'unavailable'],
  [504, 'deadline_exceeded', 'timeout'],
])('turns the answer %i %s into "%s" without repeating what Google wrote', async (status, code, expected) => {
  const error = await problem(() => json({ error: { code, message: 'You wrote: my secret' } }, status))
  expect(error.problem).toBe(expected)
  expect(error.message).toBe(`gemini: ${status} ${code}`)
})

it('copes with a broken connection, a slow answer, and answers it does not understand', async () => {
  expect((await problem(() => Promise.reject(new TypeError('fetch failed: secret')))).message).toBe('gemini: TypeError')
  expect((await problem(() => Promise.reject(new DOMException('slow', 'TimeoutError')))).problem).toBe('timeout')
  for (const answer of [() => json({}), () => new Response('<html>'), () => json(null), () => json({ status: 'failed', steps: [] }), () => json(good('  '))]) expect((await problem(answer)).problem).toBe('unavailable')
  expect((await problem(() => json({ error: { code: 'my secret text' } }, 400))).message).toBe('gemini: 400 unknown')
})
