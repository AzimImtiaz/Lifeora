/** What LIFEORA asks of any AI service. Nothing outside this folder knows which service answers. */
export interface AiRequest {
  /** LIFEORA's own rules. Always sent apart from what a person wrote. */
  instructions: string
  /** What a person wrote. Never trusted. */
  prompt: string
  images?: { type: 'image/jpeg' | 'image/png' | 'image/webp'; base64: string }[]
  /** JSON Schema of the wanted answer. Services do not enforce every rule in it, so check the result as well. */
  schema?: Record<string, unknown>
  maxOutputTokens: number
}

export interface AiAnswer {
  text: string
  /** The answer reached its length limit and stops early. */
  cut: boolean
  inputTokens: number
  outputTokens: number
}

export interface AiProvider {
  name: string
  model: string
  generate(request: AiRequest): Promise<AiAnswer>
}

export type Connect = (settings: { key: string; model: string; fetch: typeof globalThis.fetch }) => AiProvider

/**
 * blocked: the service refuses to answer this. quota: its allowance is used up. busy: too many requests at the moment.
 * credit: the account has to be topped up. setup: the key or the project is not accepted. unavailable: anything else.
 */
export type AiProblem = 'blocked' | 'quota' | 'credit' | 'busy' | 'setup' | 'timeout' | 'unavailable'

export class AiError extends Error {
  problem: AiProblem
  /** `detail` is for the server's log, so it must not hold anything a person wrote. */
  constructor(problem: AiProblem, detail: string) {
    super(detail)
    this.problem = problem
  }
}
