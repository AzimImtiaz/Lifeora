import { nothing, post } from './http.ts'
import { AiError, type Connect } from './provider.ts'

// https://developers.openai.com/api/docs/guides/text
interface Answer {
  status?: string
  incomplete_details?: { reason?: string } | null
  output?: { type?: string; content?: { type?: string; text?: string }[] }[]
  usage?: { input_tokens?: number; output_tokens?: number }
}

const NO_CREDIT = /^(insufficient_quota|credit_balance_exhausted|\w+_(spend|usage)_limit_exceeded)$/

export const createOpenAi: Connect = ({ key, model, fetch }) => ({
  name: 'openai',
  model,
  async generate({ instructions, prompt, images = [], schema, maxOutputTokens }) {
    const { status, incomplete_details, output = [], usage = {} } = await post<Answer>(fetch, 'openai', {
      url: 'https://api.openai.com/v1/responses',
      headers: { authorization: `Bearer ${key}` },
      body: {
        model,
        instructions,
        input: images.length
          ? [{ role: 'user', content: [{ type: 'input_text', text: prompt }, ...images.map(({ type, base64 }) => ({ type: 'input_image', image_url: `data:${type};base64,${base64}` }))] }]
          : prompt,
        max_output_tokens: maxOutputTokens,
        reasoning: { effort: 'none' },
        ...(schema && { text: { format: { type: 'json_schema', name: 'answer', schema, strict: true } } }),
        // OpenAI keeps answers for later turns unless told not to.
        store: false,
      },
      problemOf: (codes) => (codes.includes('invalid_prompt') ? 'blocked' : codes.some((code) => NO_CREDIT.test(code)) ? 'credit' : undefined),
    })
    const parts = output.filter((item) => item.type === 'message').flatMap((item) => item.content ?? [])
    if (parts.some((part) => part.type === 'refusal') || incomplete_details?.reason === 'content_filter') throw new AiError('blocked', 'openai: refused')
    const text = parts
      .map((part) => (part.type === 'output_text' ? (part.text ?? '') : ''))
      .join('')
      .trim()
    if (!text || !['completed', 'incomplete'].includes(status ?? '')) throw nothing('openai', status)
    return { text, cut: status === 'incomplete', inputTokens: usage.input_tokens ?? 0, outputTokens: usage.output_tokens ?? 0 }
  },
})
