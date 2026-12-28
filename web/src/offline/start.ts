import type { Engine } from './engine'

/** Starts the database of this device in its own thread. `stop` frees its memory. */
export async function startEngine(userId: string): Promise<Engine & { stop: () => void }> {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  const waiting = new Map<number, { resolve: (value: never) => void; reject: (reason: Error) => void }>()
  let last = 0
  const fail = (reason: string) => {
    for (const { reject } of waiting.values()) reject(new Error(reason))
    waiting.clear()
  }
  worker.onmessage = ({ data }: MessageEvent<{ id: number; result?: never; error?: string }>) => {
    const call = waiting.get(data.id)
    waiting.delete(data.id)
    if (data.error === undefined) call?.resolve(data.result as never)
    else call?.reject(new Error(data.error))
  }
  worker.onerror = (event) => fail(event.message || 'The database of this device stopped.')
  const call = <T>(name: string, ...args: unknown[]) =>
    new Promise<T>((resolve, reject) => {
      waiting.set(++last, { resolve, reject })
      worker.postMessage({ id: last, name, args })
    })
  const stop = () => {
    worker.terminate()
    fail('The database of this device was closed.')
  }
  try {
    await call('start', userId)
  } catch (error) {
    stop()
    throw error
  }
  return { load: (tables) => call('load', tables), repeat: (changes) => call('repeat', changes), ask: (request) => call('ask', request), stop }
}
