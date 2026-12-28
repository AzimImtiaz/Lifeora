import { AiError, type AiProblem } from './provider.ts'

const TIMEOUT_MS = 40_000
/** Codes come from outside and go into the log, so only something that looks like a code is kept. */
const word = (value: unknown) => (typeof value === 'string' && /^\w{1,60}$/.test(value) ? value : '')

interface Failure {
  error?: { code?: unknown; type?: unknown; details?: { error_code?: unknown } | { reason?: unknown }[] | null }
}

/**
 * Sends one request and returns the answer's body. Every failure becomes an AiError that holds the service's
 * status and codes, but never its message, which can repeat what the person wrote.
 * `problemOf` knows the codes of one service; what it leaves open is decided by the status.
 */
export async function post<T>(
  fetch: typeof globalThis.fetch,
  service: string,
  { url, headers, body, problemOf }: { url: string; headers: Record<string, string>; body: unknown; problemOf: (codes: string[], status: number) => AiProblem | undefined },
): Promise<T> {
  let response: Response
  let answer: unknown
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    answer = await response.json().catch((error: unknown) => {
      if (error instanceof SyntaxError) return null
      throw error
    })
  } catch (error) {
    const name = error instanceof Error ? error.name : 'unknown'
    throw new AiError(name === 'TimeoutError' ? 'timeout' : 'unavailable', `${service}: ${name}`)
  }
  if (response.ok) return (answer ?? {}) as T
  // Google puts some errors into a list, and the reason into a list of details.
  const { code, type, details } = ((Array.isArray(answer) ? answer[0] : answer) as Failure | null)?.error ?? {}
  const codes = [code, type, ...(Array.isArray(details) ? details.map((one) => one?.reason) : [details?.error_code])].map(word).filter(Boolean)
  throw new AiError(problemOf(codes, response.status) ?? byStatus(response.status), `${service}: ${response.status} ${codes.join(' ') || 'unknown'}`)
}

function byStatus(status: number): AiProblem {
  if (status === 402) return 'credit'
  if ([401, 403, 404].includes(status)) return 'setup'
  if ([429, 503, 529].includes(status)) return 'busy'
  return status === 504 ? 'timeout' : 'unavailable'
}

/** For an answer without usable text. */
export const nothing = (service: string, status: unknown) => new AiError('unavailable', `${service}: no text, status ${word(status) || 'unknown'}`)
