import { createAnthropic } from './anthropic.ts'
import { createDeepSeek } from './deepseek.ts'
import { createGemini } from './gemini.ts'
import { createOpenAi } from './openai.ts'
import type { Connect } from './provider.ts'

/**
 * The AI services, by the names the app uses. One is offered only while its key is among the server's secrets.
 * The first one with a key answers when the app does not choose. Models: the smallest current one of each, checked on 28 December 2026.
 */
export const SERVICES: Record<string, { secret: string; model: string; connect: Connect }> = {
  gemini: { secret: 'GEMINI_API_KEY', model: 'gemini-3.5-flash-lite', connect: createGemini },
  chatgpt: { secret: 'OPENAI_API_KEY', model: 'gpt-6-luna', connect: createOpenAi },
  claude: { secret: 'ANTHROPIC_API_KEY', model: 'claude-haiku-5-5', connect: createAnthropic },
  deepseek: { secret: 'DEEPSEEK_API_KEY', model: 'deepseek-flash', connect: createDeepSeek },
}
