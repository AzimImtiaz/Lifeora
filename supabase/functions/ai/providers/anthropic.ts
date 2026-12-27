import { nothing, post } from './http.ts'
import { AiError, type Connect } from './provider.ts'

// https://platform.claude.com/docs/en/api/messages/create
interface Message {
  content?: { type?: string; text?: string }[]
  stop_reason?: string
  usage?: { input_tokens?: number; output_tokens?: number }
}

export const createAnthropic: Connect = ({ key, model, fetch }) => ({
  name: 'anthropic',
  model,
  async generate({ instructions, prompt, images = [], schema, maxOutputTokens }) {
    const { content = [], stop_reason, usage = {} } = await post<Message>(fetch, 'anthropic', {
      url: 'https://api.anthropic.com/v1/messages',
      headers: { 'x-api-key': key, 'anthropic-version': '2026-10-21' },
      body: {
        model,
        system: instructions,
        messages: [{ role: 'user', content: [...images.map(({ type, base64 }) => ({ type: 'image', source: { type: 'base64', media_type: type, data: base64 } })), { type: 'text', text: prompt }] }],
        max_tokens: maxOutputTokens,
        // Thinking would use up the limit above. Not every Claude model can do without it.
        thinking: { type: 'disabled' },
        ...(schema && { output_config: { format: { type: 'json_schema', schema } } }),
      },
      problemOf: (codes) => (codes.includes('enforced_spend_limit_reached') ? 'credit' : codes.includes('timeout_error') ? 'timeout' : undefined),
    })
    if (stop_reason === 'refusal') throw new AiError('blocked', 'anthropic: refused')
    const text = content
      .map((part) => (part.type === 'text' ? (part.text ?? '') : ''))
      .join('')
      .trim()
    const cut = stop_reason === 'max_tokens' || stop_reason === 'model_context_window_exceeded'
    if (!text || !(cut || stop_reason === 'end_turn')) throw nothing('anthropic', stop_reason)
    return { text, cut, inputTokens: usage.input_tokens ?? 0, outputTokens: usage.output_tokens ?? 0 }
  },
})
