import type { Change, Row } from './engine'
import { store, type Place } from './store'

/** A file that was added or removed without a connection. */
export interface FileStep {
  file: 'add' | 'remove'
  path: string
  type?: string
}
export type Step = { id: string; at: number } & (Change | FileStep)
export const isFile = (step: Step): step is Step & FileStep => 'file' in step

/** A change that the person has to decide about, because the account says something else. */
export interface Problem {
  /** Table and name of the row. */
  id: string
  table: string
  key: string
  kind: 'changed' | 'gone' | 'refused' | 'removed'
  /** What was written on this device, and what the account has in the same places. */
  mine: Row
  theirs: Row
  /** The whole row of this device. */
  row: Row
  message: string
  at: number
}
/** Rows that the account already had under another number: this device's number and the account's. */
export type Renamed = Record<string, string>
interface Hidden {
  iv: Uint8Array<ArrayBuffer>
  data: ArrayBuffer
}

/**
 * What this device keeps for one person, encrypted with a key that the browser or phone lets LIFEORA use but not read out.
 * Steps are named by time and number, so they come back in the order they were made.
 */
export function createKept(userId: string) {
  const at = (rest: string) => `${userId}:${rest}`
  let lock: Promise<CryptoKey> | undefined
  const key = () =>
    (lock ??= (async () => {
      const known = await store.get<CryptoKey>('meta', at('lock'))
      if (known) return known
      const made = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
      await store.put([['meta', at('lock'), made]])
      return made
    })().catch((error: unknown) => {
      lock = undefined
      throw error
    }))
  const hideBytes = async (bytes: BufferSource): Promise<Hidden> => {
    const iv = crypto.getRandomValues(new Uint8Array(12))
    return { iv, data: await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(), bytes) }
  }
  const showBytes = async ({ iv, data }: Hidden) => crypto.subtle.decrypt({ name: 'AES-GCM', iv }, await key(), data)
  const hide = (value: unknown) => hideBytes(new TextEncoder().encode(JSON.stringify(value)))
  const show = async <T>(hidden: Hidden) => JSON.parse(new TextDecoder().decode(await showBytes(hidden))) as T
  const read = async <T>(place: Place, name: string) => {
    const hidden = await store.get<Hidden>(place, at(name))
    return hidden && show<T>(hidden)
  }
  let last = 0
  /** Also after the clock of the device was set back, new steps come after the old ones. */
  const nextId = async () => {
    last ||= Number(
      (await store.keys('steps', at('')))
        .at(-1)
        ?.slice(userId.length + 1)
        .split('-')[0] ?? 0,
    )
    last = Math.max(last + 1, Date.now() * 1000)
    return `${String(last).padStart(17, '0')}-${crypto.randomUUID().slice(0, 8)}`
  }

  return {
    /** When every table was last read from the account. */
    copiedAt: () => read<number>('meta', 'copied'),
    saveTables: async (tables: Record<string, Row[]>, all: boolean) => {
      const hidden = await Promise.all(Object.entries(tables).map(async ([name, rows]) => ['rows', at(name), await hide(rows)] as [Place, string, unknown]))
      await store.put(all ? [...hidden, ['meta', at('copied'), await hide(Date.now())]] : hidden)
    },
    tables: async () => {
      const names = await store.keys('rows', at(''))
      return Object.fromEntries(await Promise.all(names.map(async (name) => [name.slice(userId.length + 1), (await read<Row[]>('rows', name.slice(userId.length + 1))) ?? []] as const)))
    },

    steps: async () => Promise.all((await store.all<Hidden>('steps', at(''))).map((hidden) => show<Step>(hidden))),
    stepCount: async () => (await store.keys('steps', at(''))).length,
    /** Files are written in the same go as the step that needs them. */
    addSteps: async (steps: (Change | FileStep)[], bytes?: ArrayBuffer) => {
      const made: Step[] = []
      for (const step of steps) made.push({ ...step, id: await nextId(), at: Date.now() } as Step)
      const entries: [Place, string, unknown][] = await Promise.all(made.map(async (step) => ['steps', at(step.id), await hide(step)] as [Place, string, unknown]))
      for (const step of made) if (isFile(step)) entries.push(['files', at(step.path), step.file === 'add' && bytes ? { ...(await hideBytes(bytes)), type: step.type, size: bytes.byteLength } : undefined])
      await store.put(entries)
    },
    /** Ends a step and, in the same go, keeps what it led to. */
    endStep: async (id: string, problems?: Problem[], renamed?: Renamed) => {
      const entries: [Place, string, unknown][] = [['steps', at(id), undefined]]
      if (problems) entries.push(['meta', at('problems'), problems.length ? await hide(problems) : undefined])
      if (renamed) entries.push(['meta', at('renamed'), await hide(renamed)])
      await store.put(entries)
    },
    renamed: async () => (await read<Renamed>('meta', 'renamed')) ?? {},
    clearRenamed: () => store.put([['meta', at('renamed'), undefined]]),
    problems: async () => (await read<Problem[]>('meta', 'problems')) ?? [],
    saveProblems: async (problems: Problem[]) => store.put([['meta', at('problems'), problems.length ? await hide(problems) : undefined]]),

    files: async () => new Set((await store.keys('files', at(''))).map((name) => name.slice(userId.length + 1))),
    keepFile: async (path: string, bytes: ArrayBuffer, type: string) => store.put([['files', at(path), { ...(await hideBytes(bytes)), type, size: bytes.byteLength }]]),
    readFile: async (path: string) => {
      const found = await store.get<Hidden & { type: string }>('files', at(path))
      return found && { bytes: await showBytes(found), type: found.type }
    },
    dropFiles: async (paths: string[]) => store.put(paths.map((path) => ['files', at(path), undefined])),

    /** Removes the copy. What is not in the account yet stays, with its files, unless all of it has to go. */
    forget: async (everything: boolean) => {
      const steps = everything ? [] : await Promise.all((await store.all<Hidden>('steps', at(''))).map((hidden) => show<Step>(hidden)))
      const needed = new Set(steps.filter(isFile).map((step) => step.path))
      await store.clear('rows', at(''))
      const files = (await store.keys('files', at(''))).filter((name) => !needed.has(name.slice(userId.length + 1)))
      await store.put([...files.map((name) => ['files', name, undefined] as [Place, string, unknown]), ['meta', at('copied'), undefined]])
      if (!everything) return
      await store.clear('steps', at(''))
      await store.clear('meta', at(''))
      lock = undefined
    },
  }
}
export type Kept = ReturnType<typeof createKept>
