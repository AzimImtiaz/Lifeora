import { nothing, post } from './http.ts'
import type { Connect } from './provider.ts'

// https://ai.google.dev/gemini-api/docs/interactions-overview
interface Interaction {
  status?: string
  steps?: { type?: string; content?: { type?: string; text?: string }[] }[]
  usage?: { total_input_tokens?: number; total_output_tokens?: number; total_thought_tokens?: number }
}

const BLOCKED = ['safety', 'jailbreak', 'prohibited_content', 'blocklist']

export const createGemini: Connect = ({ key, model, fetch }) => ({
  name: 'gemini',
  model,
  async generate({ instructions, prompt, images = [], schema, maxOutputTokens }) {
    const { status, steps = [], usage = {} } = await post<Interaction>(fetch, 'gemini', {
      url: 'https://generativelanguage.googleapis.com/v1beta/interactions',
      // In a header, because addresses end up in logs.
      headers: { 'x-goog-api-key': key },
      body: {
        model,
        system_instruction: instructions,
        input: images.length ? [{ type: 'text', text: prompt }, ...images.map(({ type, base64 }) => ({ type: 'image', mime_type: type, data: base64 }))] : prompt,
        generation_config: { max_output_tokens: maxOutputTokens, thinking_level: 'minimal' },
        ...(schema && { response_format: { type: 'text', mime_type: 'application/json', schema } }),
        // Google keeps requests for later turns unless told not to.
        store: false,
      },
      problemOf: (codes) => (codes.some((code) => BLOCKED.includes(code)) ? 'blocked' : codes.includes('quota_exceeded') ? 'quota' : codes.includes('API_KEY_INVALID') ? 'setup' : undefined),
    })
    const text = steps
      .filter((step) => step.type === 'model_output')
      .flatMap((step) => step.content ?? [])
      .map((part) => (part.type === 'text' ? (part.text ?? '') : ''))
      .join('')
      .trim()
    if (!text || !['completed', 'incomplete'].includes(status ?? '')) throw nothing('gemini', status)
    // Thinking counts, and costs, as output.
    return { text, cut: status === 'incomplete', inputTokens: usage.total_input_tokens ?? 0, outputTokens: (usage.total_output_tokens ?? 0) + (usage.total_thought_tokens ?? 0) }
  },
})
