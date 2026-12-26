// @vitest-environment node
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { runInNewContext } from 'node:vm'
import { expect, it } from 'vitest'

const code = readFileSync(resolve(import.meta.dirname, '../../sw.js'), 'utf8')
const PAGE = 'https://syntra.test/index.html'

function worker(network: () => Promise<Response>) {
  const listeners: Record<string, (event: unknown) => void> = {}
  const stored = new Map([[PAGE, new Response('cached')]])
  const cache = { put: async (request: Request, response: Response) => void stored.set(request.url, response) }
  runInNewContext(code, {
    self: { addEventListener: (type: string, listener: (event: unknown) => void) => (listeners[type] = listener), location: new URL(PAGE) },
    caches: { open: async () => cache, match: async (request: Request) => stored.get(request.url)?.clone() },
    fetch: network,
    setTimeout: () => 0,
    URL,
    Response,
  })
  return async (url: string) => {
    let answer: Promise<Response> | undefined
    const pending: Promise<unknown>[] = []
    listeners.fetch?.({ request: new Request(url), respondWith: (r: Promise<Response>) => (answer = r), waitUntil: (p: Promise<unknown>) => pending.push(p) })
    const text = answer && (await (await answer).text())
    await Promise.all(pending)
    return text
  }
}

it('serves the newest version online and refreshes the saved copy', async () => {
  let online = true
  const get = worker(async () => {
    if (!online) throw new TypeError('offline')
    return new Response('new')
  })
  expect(await get(PAGE)).toBe('new')
  online = false
  expect(await get(PAGE)).toBe('new')
})

it('falls back to the saved copy offline or when the server fails', async () => {
  expect(await worker(async () => Promise.reject(new TypeError('offline')))(PAGE)).toBe('cached')
  expect(await worker(async () => new Response('down', { status: 503 }))(PAGE)).toBe('cached')
})

it('leaves other sites alone', async () => {
  expect(await worker(async () => new Response('x'))('https://www.gstatic.com/firebase.js')).toBeUndefined()
})
