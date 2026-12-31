import type { SupabaseClient } from '@supabase/supabase-js'
import { useMemo, useSyncExternalStore } from 'react'
import { useAuth } from '../auth/context'
import { SYNCED } from '../lib/waiting'
import { readStorage, writeStorage } from '../lib/storage'
import { isNative } from '../native'
import type { Change, Engine } from './engine'
import type { Ask } from './postgrest'
import { createKept, type FileStep, type Kept, type Problem } from './kept'
import type { Send } from './sync'

export interface OfflineState {
  /** The person wants a copy on this device. */
  wanted: boolean
  /** When the copy was made. Without one, pages need a connection. */
  copiedAt?: number
  copying: boolean
  /** Pages are answered by this device. */
  local: boolean
  sending: boolean
  /** Changes that are not in the account yet. */
  steps: number
  problems: Problem[]
  /** Why the last copy failed. */
  failure?: string
}
const NOTHING: OfflineState = { wanted: false, copying: false, local: false, sending: false, steps: 0, problems: [] }

const FLAG = 'lifeora-offline:'
/** These work only with the account itself. */
const ONLINE_ONLY = ['restore_backup', 'delete_my_data', 'delete_my_account', 'my_files']
const ONLY_READ = ['money_totals', 'money_months', 'money_places', 'budget_status', 'study_totals', 'search_everything']
/** With a copy at hand, nobody has to wait longer for a dying connection. */
const PATIENCE = 8000
/** Renewing a sign-in is one small request, but the library tries for half a minute. */
const SIGN_IN_PATIENCE = 3500
const AGAIN = 30_000
const FRESH = 10 * 60_000
const AFTER_START = 4000
const AFTER_CHANGE = 2500
const NO_CONNECTION = () => new TypeError('Failed to fetch')

interface Person {
  id: string
  kept: Kept
}
interface Options {
  url: string
  key: string
  send: typeof fetch
  /** Who this device knows, without asking anybody. */
  remembered: () => string | undefined
  /** A sign-in that the server accepts now. */
  token: () => Promise<{ id: string; token: string } | undefined>
}

/** Answers LIFEORA's requests from the copy on this device while the server cannot be reached, and sends what changed afterwards. */
export function createOffline({ url, key, send: network, remembered, token }: Options) {
  let state = NOTHING
  let person: Person | undefined
  let opening: Promise<void> | undefined
  let engine: Promise<Engine & { stop: () => void }> | undefined
  let sending: Promise<boolean> | undefined
  let copying: Promise<void> | undefined
  const stale = new Set<string>()
  let timer: ReturnType<typeof setTimeout> | undefined
  let heartbeat: ReturnType<typeof setInterval> | undefined
  const listeners = new Set<() => void>()
  const set = (change: Partial<OfflineState>) => {
    state = { ...state, ...change }
    listeners.forEach((listener) => listener())
  }
  const wants = (id: string) => (readStorage(FLAG + id) ?? (isNative() ? 'on' : 'off')) === 'on'
  const look = async ({ kept }: Person) => set({ steps: await kept.stepCount(), problems: await kept.problems() })

  /** One writer at a time, so changes are kept in the order they were made. */
  let line: Promise<unknown> = Promise.resolve()
  const inLine = <T>(work: () => Promise<T>): Promise<T> => {
    const mine = line.then(work, work)
    line = mine.catch(() => undefined)
    return mine
  }

  /** The person this device knows, with what is kept for them. */
  async function current(): Promise<Person | undefined> {
    const id = remembered()
    if (!id) return undefined
    if (person?.id !== id) {
      stop()
      const next = { id, kept: createKept(id) }
      person = next
      set({ ...NOTHING, wanted: wants(id) })
      opening = (async () => {
        const copiedAt = await next.kept.copiedAt()
        if (person !== next) return
        set({ copiedAt })
        await look(next)
      })().catch(() => {
        // Without storage there is no copy, and everything works with a connection as before.
        if (person === next) set({ wanted: false })
      })
    }
    await opening
    return person?.id === id ? person : undefined
  }

  function stop() {
    void engine?.then((one) => one.stop()).catch(() => undefined)
    engine = undefined
    clearTimeout(timer)
    clearInterval(heartbeat)
    heartbeat = undefined
    stale.clear()
  }

  function start({ id, kept }: Person) {
    engine ??= (async () => {
      const { startEngine } = await import('./start')
      const one = await startEngine(id)
      try {
        await one.load(await kept.tables())
        await one.repeat((await kept.steps()).filter((step) => 'table' in step))
        return one
      } catch (error) {
        one.stop()
        throw error
      }
    })()
    engine.catch(() => (engine = undefined))
    return engine
  }

  function goLocal() {
    if (state.local) return
    set({ local: true })
    heartbeat ??= setInterval(() => void comeBack(), AGAIN)
  }

  const server: Send = async (method, path, { body, headers } = {}) => {
    const access = await token()
    // What belongs to one person is never sent as somebody else.
    if (!access || access.id !== person?.id) throw NO_CONNECTION()
    return network(`${url}/${path}`, { method, body, headers: { apikey: key, authorization: `Bearer ${access.token}`, ...(typeof body === 'string' && { 'content-type': 'application/json' }), ...headers } })
  }

  /** Sends what waits and returns to the server. True when pages can be answered by the server again. */
  function comeBack(): Promise<boolean> {
    if (!navigator.onLine) return Promise.resolve(false)
    sending ??= (async () => {
      const one = await current()
      if (!one || (!state.local && !state.steps)) return true
      set({ sending: true })
      const wasLocal = state.local
      const work = async () => {
        const { sendSteps } = await import('./sync')
        for (;;) {
          await sendSteps(one.kept, server, () => look(one))
          if (person !== one) return false
          if (!(await server('GET', 'rest/v1/profiles?select=user_id&limit=1')).ok) return false
          // Something may have been written while the last step was on its way.
          const done = await inLine(async () => {
            if (await one.kept.stepCount()) return false
            await one.kept.clearRenamed()
            stop()
            set({ local: false, steps: 0 })
            return true
          })
          if (done) break
        }
        return true
      }
      const back = await ('locks' in navigator ? (navigator.locks.request(`lifeora-offline-${one.id}`, work) as Promise<boolean>) : work())
      if (back) {
        void copy()
        if (wasLocal || state.steps === 0) window.dispatchEvent(new Event(SYNCED))
      }
      return back
    })()
      .catch(() => false)
      .finally(() => {
        sending = undefined
        set({ sending: false })
      })
    return sending
  }

  /** Reads the account again, all of it or the parts that changed. */
  function copy(all = true): Promise<void> {
    if (all) stale.add('*')
    copying ??= (async () => {
      const one = await current()
      if (!one || !state.wanted || state.local || state.steps) return
      const { COPIED, readTables, copyFiles } = await import('./sync')
      const whole = stale.has('*') || !state.copiedAt
      const names = whole ? COPIED : [...stale]
      stale.clear()
      set({ copying: true, failure: undefined })
      try {
        const tables = await readTables(names, server)
        // What changed meanwhile is read again right after this.
        if (person !== one || !state.wanted || state.local || state.steps) return
        await one.kept.saveTables(tables, whole)
        if (whole) {
          set({ copiedAt: Date.now() })
          await copyFiles(await one.kept.tables(), one.kept, server, () => person === one && state.wanted && !state.local)
        }
      } catch (error) {
        names.forEach((name) => stale.add(name))
        set({ failure: error instanceof DOMException ? 'There is not enough space on this device.' : 'The copy could not be made. Check your connection and try again.' })
      }
    })()
      .catch(() => undefined)
      .finally(() => {
        copying = undefined
        set({ copying: false })
        if (stale.size && !state.failure && !state.local) later()
      })
    return copying
  }
  const later = (wait = AFTER_CHANGE) => {
    clearTimeout(timer)
    timer = setTimeout(() => void copy(false), wait)
  }

  const isFiles = (path: string) => path.startsWith('/storage/v1/object/attachments')
  const callOf = (path: string) => /^\/rest\/v1\/rpc\/(\w+)/.exec(path)?.[1]

  /** Keeps the copy near the account after something changed there. */
  async function follow({ kept }: Person, method: string, path: string, body: BodyInit | null | undefined, response: Response) {
    if (isFiles(path)) {
      const name = decodeURIComponent(path.replace('/storage/v1/object/attachments/', ''))
      if (method === 'GET') await kept.keepFile(name, await response.clone().arrayBuffer(), response.headers.get('content-type') ?? '')
      else if (method === 'POST' && body instanceof ArrayBuffer) await kept.keepFile(name, body, 'application/octet-stream')
      return
    }
    if (method === 'GET') return
    const { touched, touchedBy } = await import('./sync')
    const call = callOf(path)
    if (call && ONLY_READ.includes(call)) return
    for (const table of call ? touchedBy(call) : touched(path.replace('/rest/v1/', ''))) stale.add(table)
    later()
  }

  const reply = (status: number, body: BodyInit | null, type = 'application/json') => new Response(body, { status, headers: { 'content-type': type } })

  /** A database that broke is started again by the next request, from what is kept. */
  async function asked(one: Person, ask: Ask) {
    const mine = start(one)
    try {
      return await (await mine).ask(ask)
    } catch {
      if (engine === mine) {
        void mine.then((old) => old.stop()).catch(() => undefined)
        engine = undefined
      }
      throw NO_CONNECTION()
    }
  }

  /** Answers from this device. Changes are written down before the page hears that they are saved. */
  async function here(one: Person, method: string, address: URL, headers: Headers, body: BodyInit | null | undefined): Promise<Response> {
    const path = address.pathname
    if (ONLINE_ONLY.includes(callOf(path) ?? '')) throw NO_CONNECTION()
    const note = async (steps: (Change | FileStep)[], bytes?: ArrayBuffer) => {
      await one.kept.addSteps(steps, bytes)
      await look(one)
    }
    if (isFiles(path)) {
      const name = decodeURIComponent(path.replace(/^\/storage\/v1\/object\/attachments\/?/, ''))
      if (method === 'GET') {
        const file = await one.kept.readFile(name)
        if (!file) throw NO_CONNECTION()
        return reply(200, file.bytes, file.type)
      }
      if (method === 'POST') {
        const bytes = await new Response(body).arrayBuffer()
        await inLine(() => note([{ file: 'add', path: name, type: headers.get('content-type') ?? 'application/octet-stream' }], bytes))
        return reply(200, JSON.stringify({ Key: `attachments/${name}`, Id: crypto.randomUUID() }))
      }
      const { prefixes } = JSON.parse(String(body)) as { prefixes: string[] }
      await inLine(() => note(prefixes.map((file) => ({ file: 'remove', path: file }))))
      return reply(200, JSON.stringify(prefixes.map((file) => ({ name: file }))))
    }
    const ask = { method, url: address.href, body: typeof body === 'string' ? body : '', prefer: headers.get('prefer') ?? '', accept: headers.get('accept') ?? '' }
    if (method === 'GET') {
      const answer = await asked(one, ask)
      return reply(answer.status, answer.body)
    }
    return inLine(async () => {
      const answer = await asked(one, ask)
      const real = answer.changes.filter((change) => change.op !== 'UPDATE' || JSON.stringify({ ...change.old, updated_at: 0 }) !== JSON.stringify({ ...change.new, updated_at: 0 }))
      if (real.length) {
        try {
          await note(real)
        } catch {
          // It could not be written down, so it must not look saved. The database starts again from what is kept.
          void engine?.then((old) => old.stop()).catch(() => undefined)
          engine = undefined
          return reply(400, JSON.stringify({ code: '23514', message: 'This device could not keep the change. Free some space and try again.' }))
        }
      }
      return reply(answer.status, answer.body)
    })
  }

  /** Stands in for the browser's own way of sending a request. */
  const fetch: typeof globalThis.fetch = async (input, init = {}) => {
    const address = new URL(input instanceof Request ? input.url : String(input))
    const path = address.pathname
    if (address.origin !== new URL(url).origin || !(path.startsWith('/rest/v1/') || isFiles(path))) return network(input, init)
    const one = await current()
    if (!one || !state.wanted) return network(input, init)
    if (!state.copiedAt) {
      // Changes from before the last sign-out go first. There is nothing here to answer with.
      if (state.steps) await Promise.race([comeBack(), new Promise((resolve) => setTimeout(resolve, PATIENCE))])
      return network(input, init)
    }
    const method = (init.method ?? 'GET').toUpperCase()
    const headers = new Headers(init.headers)
    let body = init.body
    const call = callOf(path)
    // With its own number, a new entry can be sent again without becoming two.
    if (method === 'POST' && !call && !isFiles(path) && typeof body === 'string' && !headers.get('prefer')?.includes('merge-duplicates')) {
      const rows = JSON.parse(body) as object | object[]
      const numbered = [rows].flat().map((row) => ({ id: crypto.randomUUID(), ...row }))
      body = JSON.stringify(Array.isArray(rows) ? numbered : numbered[0])
      if (address.searchParams.has('columns')) address.searchParams.set('columns', [...new Set(numbered.flatMap(Object.keys))].map((column) => `"${column}"`).join())
    }
    const answerHere = () => here(one, method, address, headers, body)

    if (!navigator.onLine) goLocal()
    else if (!state.local && state.steps && !(await Promise.race([comeBack(), new Promise<false>((resolve) => setTimeout(() => resolve(false), PATIENCE))]))) goLocal()
    if (state.local) {
      try {
        return await answerHere()
      } catch (error) {
        // The connection came back in this moment, and the database here was closed.
        if (state.local || method !== 'GET') throw error
      }
    }

    const read = method === 'GET' || ONLY_READ.includes(call ?? '')
    try {
      const signal = read && !isFiles(path) ? AbortSignal.any([AbortSignal.timeout(PATIENCE), ...(init.signal ? [init.signal] : [])]) : init.signal
      const response = await network(address, { ...init, body, signal })
      // A gateway without the database behind it, or the sign-in page of a public network.
      if ([502, 503, 504, 520, 521, 522, 523, 524].includes(response.status) || (method === 'GET' && response.ok && !isFiles(path) && !response.headers.get('content-type')?.includes('json'))) throw NO_CONNECTION()
      if (response.ok) await follow(one, method, path, body, response).catch(() => undefined)
      return response
    } catch (error) {
      if (init.signal?.aborted) throw error
      goLocal()
      // A call that writes several things may have arrived. Doing it here as well could do it twice, so the person decides.
      if (call && !read) throw error
      return answerHere()
    }
  }

  const onOnline = () => void comeBack()
  const onOffline = () => void current().then((one) => one && state.wanted && state.copiedAt && goLocal())
  const onVisible = () => {
    if (document.visibilityState !== 'visible') {
      // The app may be closed now, so the copy is brought up to date first.
      if (stale.size) void copy(false)
    } else if (state.local || state.steps) void comeBack()
    else if (state.copiedAt && Date.now() - state.copiedAt > FRESH) void copy()
  }
  // Some tools use the client outside a browser. There is no copy there.
  if (typeof window !== 'undefined') {
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    document.addEventListener('visibilitychange', onVisible)
  }

  return {
    fetch,
    /** Asks the server only while it can be reached. Undefined means that this device answers by itself. */
    async unlessAway<T>(ask: () => Promise<T>): Promise<T | undefined> {
      if (!(await current()) || !state.wanted || !state.copiedAt) return ask()
      if (!navigator.onLine) goLocal()
      if (state.local) return undefined
      let timer: ReturnType<typeof setTimeout> | undefined
      const late = new Promise<undefined>((resolve) => (timer = setTimeout(() => resolve(undefined), SIGN_IN_PATIENCE)))
      const answer = await Promise.race([ask(), late])
      clearTimeout(timer)
      if (answer === undefined) goLocal()
      return answer
    },
    read: () => state,
    watch: (listener: () => void) => {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    /** Called when somebody signed in or out. The copies of everybody else leave this device; what is not in their account yet stays, encrypted. */
    async signedIn(id: string | undefined) {
      if (person && person.id !== id) {
        stop()
        person = undefined
        set(NOTHING)
      }
      for (const name of Object.keys(localStorage).filter((one) => one.startsWith(`${FLAG}copy:`))) {
        const other = name.slice(`${FLAG}copy:`.length)
        if (other === id) continue
        localStorage.removeItem(name)
        await createKept(other)
          .forget(false)
          .catch(() => writeStorage(name, 'yes'))
      }
      if (!id || !(await current()) || !state.wanted) return
      writeStorage(`${FLAG}copy:${id}`, 'yes')
      if (!navigator.onLine && state.copiedAt) goLocal()
      else if (state.steps) void comeBack()
      else if (!state.copiedAt || Date.now() - state.copiedAt > FRESH) {
        stale.add('*')
        later(AFTER_START)
      }
    },
    comeBack,
    async turnOn() {
      const one = await current()
      if (!one) return
      writeStorage(FLAG + one.id, 'on')
      writeStorage(`${FLAG}copy:${one.id}`, 'yes')
      set({ wanted: true })
      void navigator.storage?.persist?.()
      await copy()
    },
    /** Only when everything is in the account. */
    async turnOff() {
      const one = await current()
      if (!one || state.steps || state.problems.length || state.local) return false
      writeStorage(FLAG + one.id, 'off')
      set({ wanted: false })
      await copying
      await one.kept.forget(true)
      localStorage.removeItem(`${FLAG}copy:${one.id}`)
      set({ copiedAt: undefined })
      return true
    },
    copy: () => copy(),
    async settle(problem: Problem, choice: 'mine' | 'theirs') {
      const one = await current()
      if (!one) return
      const { settle } = await import('./sync')
      await settle(problem, choice, server, one.kept)
      await look(one)
      window.dispatchEvent(new Event(SYNCED))
      void copy()
    },
    /** For deleting the account or all data. */
    async forgetAll(id: string, again: boolean) {
      if (person?.id === id) stop()
      await createKept(id)
        .forget(true)
        .catch(() => undefined)
      person = undefined
      set(NOTHING)
      if (again) await this.signedIn(id)
    },
    dispose() {
      stop()
      person = undefined
      set(NOTHING)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
      document.removeEventListener('visibilitychange', onVisible)
    },
  }
}
export type Offline = ReturnType<typeof createOffline>

const known = new WeakMap<SupabaseClient, Offline>()
export const connectOffline = (client: SupabaseClient, offline: Offline) => void known.set(client, offline)
export const offlineOf = (client: SupabaseClient) => known.get(client)

const never = () => () => undefined
/** What this device can do without a connection right now. */
export function useOffline(): OfflineState & { offline?: Offline } {
  const auth = useAuth()
  const offline = auth.status === 'signedIn' ? offlineOf(auth.client) : undefined
  const state = useSyncExternalStore(offline?.watch ?? never, () => offline?.read() ?? NOTHING)
  return useMemo(() => ({ ...state, offline }), [state, offline])
}
