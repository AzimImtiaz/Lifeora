import { AiError, type AiProblem, type AiProvider } from './provider.ts'

// https://ai.google.dev/gemini-api/docs/interactions-overview
const ADDRESS = 'https://generativelanguage.googleapis.com/v1beta/interactions'
const TIMEOUT_MS = 40_000

interface Interaction {
  status?: string
  steps?: { type?: string; content?: { type?: string; text?: string }[] }[]
  usage?: { total_input_tokens?: number; total_output_tokens?: number; total_thought_tokens?: number }
}

const BLOCKED = ['safety', 'jailbreak', 'prohibited_content', 'blocklist']

function problemOf(status: number, code: string): AiProblem {
  if (BLOCKED.includes(code)) return 'blocked'
  if (status === 429) return code === 'quota_exceeded' ? 'quota' : 'busy'
  if ([401, 402, 403, 404].includes(status)) return 'setup'
  if (status === 504) return 'timeout'
  return 'unavailable'
}

export function createGemini({ key, model, fetch }: { key: string; model: string; fetch: typeof globalThis.fetch }): AiProvider {
  return {
    name: 'gemini',
    model,
    async generate({ instructions, prompt, images = [], schema, maxOutputTokens }) {
      let response: Response
      let body: unknown
      try {
        response = await fetch(ADDRESS, {
          method: 'POST',
          // In a header, because addresses end up in logs.
          headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
          body: JSON.stringify({
            model,
            system_instruction: instructions,
            input: images.length ? [{ type: 'text', text: prompt }, ...images.map(({ type, base64 }) => ({ type: 'image', mime_type: type, data: base64 }))] : prompt,
            generation_config: { max_output_tokens: maxOutputTokens, thinking_level: 'minimal' },
            ...(schema && { response_format: { type: 'text', mime_type: 'application/json', schema } }),
            // Google keeps requests for later turns unless told not to.
            store: false,
          }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        })
        body = await response.json().catch((error: unknown) => {
          if (error instanceof SyntaxError) return null
          throw error
        })
      } catch (error) {
        const name = error instanceof Error ? error.name : 'unknown'
        throw new AiError(name === 'TimeoutError' ? 'timeout' : 'unavailable', `gemini: ${name}`)
      }
      if (!response.ok) {
        // Only the code: Google's message can repeat what the person wrote.
        const found = (body as { error?: { code?: unknown } } | null)?.error?.code
        const code = typeof found === 'string' && /^\w{1,60}$/.test(found) ? found : 'unknown'
        throw new AiError(problemOf(response.status, code), `gemini: ${response.status} ${code}`)
      }
      const { status, steps = [], usage = {} } = (body ?? {}) as Interaction
      const text = steps
        .filter((step) => step.type === 'model_output')
        .flatMap((step) => step.content ?? [])
        .map((part) => (part.type === 'text' ? (part.text ?? '') : ''))
        .join('')
        .trim()
      if (!text || !['completed', 'incomplete'].includes(status ?? '')) throw new AiError('unavailable', `gemini: no text, status ${/^\w{1,60}$/.test(status ?? '') ? status : 'unknown'}`)
      return {
        text,
        cut: status === 'incomplete',
        inputTokens: usage.total_input_tokens ?? 0,
        // Thinking counts, and costs, as output.
        outputTokens: (usage.total_output_tokens ?? 0) + (usage.total_thought_tokens ?? 0),
      }
    },
  }
}
