// @vitest-environment node
import { expect, it } from 'vitest'
import { steadyFetch } from './steadyFetch'

/** Never answers, and stops only when it is told to. */
const silent: typeof fetch = (_input, init) => new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(init.signal?.reason as Error)))
const failure = (work: Promise<unknown>) => work.then(() => 'answered', (error: Error) => `${error.name}: ${error.message}`)

it('ends a request that gets no answer, so that it can be asked once more and then reported', async () => {
  const ask = steadyFetch(20, 60_000, silent)
  expect(await failure(ask('https://x.test/rest/v1/tasks'))).toMatch(/^TypeError: fetch/)
  expect(await failure(ask('https://x.test/rest/v1/tasks', { headers: { 'X-Retry-Count': '1' } }))).toMatch(/^AbortError: fetch/)
})
it('gives files more time and leaves the AI function to its own limit', async () => {
  const signals: (AbortSignal | null | undefined)[] = []
  const ask = steadyFetch(1, 60_000, async (_input, init) => {
    signals.push(init?.signal)
    await new Promise((resolve) => setTimeout(resolve, 30))
    if (init?.signal?.aborted) throw init.signal.reason
    return new Response('ok')
  })
  expect(await failure(ask('https://x.test/storage/v1/object/attachments/a'))).toBe('answered')
  expect(await failure(ask('https://x.test/functions/v1/ai'))).toBe('answered')
  expect(signals[1]).toBeUndefined()
})
it('passes on other failures and the caller’s own wish to stop', async () => {
  expect(await failure(steadyFetch(1000, 1000, () => Promise.reject(new TypeError('Failed to fetch')))('https://x.test/rest/v1/a'))).toBe('TypeError: Failed to fetch')
  const stop = new AbortController()
  const work = failure(steadyFetch(1000, 1000, silent)('https://x.test/rest/v1/a', { signal: stop.signal }))
  stop.abort()
  expect(await work).toMatch(/^AbortError/)
})
