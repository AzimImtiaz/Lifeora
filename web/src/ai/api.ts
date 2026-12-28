import type { SupabaseClient } from '@supabase/supabase-js'
import { localTime } from '../lib/format'
import { UserError } from '../lib/useRemote'

export interface Allowance {
  allowed: boolean
  per_day: number
  remaining: number
  resets_at: string
  /** The AI services one can choose from. A server from before there was a choice does not say. */
  services?: string[]
}
export interface AiAnswer extends Allowance {
  text: string
  /** The answer reached its length limit and stops early. */
  cut: boolean
  service?: string
}

export interface ChatMessage {
  from: 'person' | 'assistant'
  text: string
}
interface Question {
  feature: string
  prompt: string
  service?: string
  /** Only for the chat: what was said before, and entries the person chose to add. */
  earlier?: ChatMessage[]
  entries?: string
}

export const MAX_PROMPT = 2000
/** For the earlier part of a conversation, in characters. The same as on the server. */
export const MAX_EARLIER = 8000

const NO_ACCESS = 'AI is not available for this account.'
const MESSAGES: Record<string, (allowance: Partial<Allowance>) => string> = {
  not_signed_in: () => 'Your sign-in has ended. Sign in again.',
  no_access: () => NO_ACCESS,
  invalid: () => 'The server could not read this question. It may not have the newest version of the AI function yet.',
  too_long: () => `The question is too long. Use at most ${MAX_PROMPT} characters.`,
  too_fast: () => 'That was a lot of questions at once. Wait a minute, then try again.',
  daily_limit: ({ resets_at }) => `You have used all your AI requests for today.${resets_at ? ` You get new ones at ${localTime(resets_at)}.` : ''}`,
  everyone_limit: ({ resets_at }) => `LIFEORA has used all its AI requests for today.${resets_at ? ` Try again after ${localTime(resets_at)}.` : ''}`,
  blocked: () => 'The AI service does not answer this question. Try to word it differently.',
  quota: () => 'The free allowance of the AI service is used up for today. Try again tomorrow.',
  credit: () => 'The account for this AI service has no credit left. The owner of LIFEORA needs to top it up. Until then, choose another service.',
  busy: () => 'The AI service is busy. Wait a minute, then try again.',
  timeout: () => 'The answer took too long. Try again, or ask something shorter.',
  unavailable: () => 'The AI service did not answer. Try again in a moment.',
  not_set_up: () => 'AI is not set up on the server yet. The key of an AI service is missing.',
  setup: () => 'The AI service refused the key or the settings of the server. The owner of LIFEORA needs to check them.',
}

/** The one way the app reaches AI. The key and the rules are on the server; the app sends only a feature's name and the text. */
export function createAiApi(client: SupabaseClient) {
  async function call<T>(options: { method: 'GET' } | { method: 'POST'; body: Question }): Promise<T> {
    const { data, error } = (await client.functions.invoke('ai', { ...options, timeout: 60_000 })) as { data: T; error: { name: string; context?: unknown } | null }
    if (!error) return data
    if (!(error.context instanceof Response)) throw new UserError('LIFEORA could not reach the server. Check your connection and try again.')
    const response = error.context
    const body = (await response.json().catch(() => null)) as ({ error?: string } & Partial<Allowance>) | null
    const message = body?.error && Object.hasOwn(MESSAGES, body.error) ? MESSAGES[body.error] : undefined
    if (message) throw new UserError(message(body ?? {}))
    if (response.status === 404) throw new UserError('AI is not set up on the server yet. The server function is missing.')
    if (response.status === 401) throw new UserError('Your sign-in has ended. Sign in again.')
    throw new UserError('That did not work. Try again in a moment.')
  }
  return {
    allowance: () => call<Allowance>({ method: 'GET' }),
    ask: (question: Question) => call<AiAnswer>({ method: 'POST', body: question }),
  }
}
