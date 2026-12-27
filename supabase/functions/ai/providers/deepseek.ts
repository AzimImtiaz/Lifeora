import { nothing, post } from './http.ts'
import { AiError, type Connect } from './provider.ts'

// https://api-docs.deepseek.com/api/create-chat-completion
interface Completion {
  choices?: { finish_reason?: string; message?: { content?: string | null } }[]
  usage?: { prompt_tokens?: number; completion_tokens?: number }
}

export const createDeepSeek: Connect = ({ key, model, fetch }) => ({
  name: 'deepseek',
  model,
  async generate({ instructions, prompt, images = [], schema, maxOutputTokens }) {
    const { choices = [], usage = {} } = await post<Completion>(fetch, 'deepseek', {
      url: 'https://api.deepseek.com/chat/completions',
      headers: { authorization: `Bearer ${key}` },
      body: {
        model,
        messages: [
          // DeepSeek can promise JSON, but not a certain form of it, so the form is part of the rules.
          { role: 'system', content: schema ? `${instructions}\n\nAnswer only with json that follows this JSON Schema:\n${JSON.stringify(schema)}` : instructions },
          { role: 'user', content: images.length ? [{ type: 'text', text: prompt }, ...images.map(({ type, base64 }) => ({ type: 'image_url', image_url: { url: `data:${type};base64,${base64}` } }))] : prompt },
        ],
        max_tokens: maxOutputTokens,
        thinking: { type: 'disabled' },
        ...(schema && { response_format: { type: 'json_object' } }),
      },
      problemOf: () => undefined,
    })
    const { finish_reason, message } = choices[0] ?? {}
    if (finish_reason === 'content_filter') throw new AiError('blocked', 'deepseek: refused')
    const text = (message?.content ?? '').trim()
    if (!text || !['stop', 'length'].includes(finish_reason ?? '')) throw nothing('deepseek', finish_reason)
    return { text, cut: finish_reason === 'length', inputTokens: usage.prompt_tokens ?? 0, outputTokens: usage.completion_tokens ?? 0 }
  },
})
