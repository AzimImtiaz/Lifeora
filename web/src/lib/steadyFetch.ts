/** How long one request may take. Answers are small, so on a slow phone connection they still arrive well within this. */
export const REQUEST_LIMIT = 15_000
/** Files take longer than words. */
const FILE_LIMIT = 120_000
/** Added by the Supabase library when it asks again by itself. */
const RETRIES = 'x-retry-count'

/**
 * Without a limit, a request on a dying connection waits for ever, and the page with it.
 * Reads are asked again once by the Supabase library; saves never are, because the first one may have arrived.
 */
export const steadyFetch = (limit = REQUEST_LIMIT, fileLimit = FILE_LIMIT, send: typeof fetch = (input, init) => fetch(input, init)): typeof fetch => async (input, init = {}) => {
  const url = input instanceof Request ? input.url : String(input)
  // The AI function has its own, longer limit.
  if (url.includes('/functions/v1/')) return send(input, init)
  const own = AbortSignal.timeout(url.includes('/storage/v1/object') ? fileLimit : limit)
  try {
    return await send(input, { ...init, signal: init.signal ? AbortSignal.any([init.signal, own]) : own })
  } catch (error) {
    if (!own.aborted) throw error
    const again = Number(new Headers(init.headers).get(RETRIES) ?? 0)
    // An "AbortError" is what stops the library from asking a third time.
    throw again ? new DOMException('fetch: no answer in time', 'AbortError') : new TypeError('fetch: no answer in time')
  }
}
