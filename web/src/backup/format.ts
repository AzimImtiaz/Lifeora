import { UserError } from '../lib/useRemote'

/**
 * The backup file, the same for every destination:
 *
 *   "LIFEORA BACKUP\r\n" | version (4 bytes) | header length (4) | header (JSON) | SHA-256 of all that
 *   then parts:  length (4, the highest bit marks the last part) | SHA-256 of the part (32) | the part, encrypted with AES-256-GCM
 *
 * The first part holds the entries, then one part for each file, and the last one lists the files.
 * The hashes find damage without the password. The encryption also covers the header, the position of a part and
 * which one is last, so parts cannot be changed, moved, swapped or cut off.
 */
const MAGIC = new TextEncoder().encode('LIFEORA BACKUP\r\n')
export const VERSION = 1
const HASH = 32
const TAG = 16
const LAST = 0x80000000
/** The current OWASP advice for PBKDF2 with SHA-256. */
const ITERATIONS = 600_000
const MOST_ITERATIONS = 5_000_000
/** Stops a prepared file from filling the memory when it is unpacked. */
const MOST_UNPACKED = 512 * 1024 * 1024
export const EXTENSION = '.lifeora'
const TYPE = 'application/octet-stream'

type Bytes = Uint8Array<ArrayBuffer>
interface Header {
  created: string
  salt: string
  iterations: number
  packed: boolean
}
export interface FileEntry {
  path: string
  size: number
}
/** A checked backup file that is still locked. */
export interface Locked {
  blob: Blob
  header: Header
  id: Bytes
  parts: { start: number; end: number }[]
}
export interface Unlocked {
  created: string
  data: unknown
  files: FileEntry[]
  /** Files whose entry existed but whose content was already gone when the backup was made. */
  missing: string[]
  readFile: (path: string) => Promise<Bytes>
}

const damaged = () => new UserError('This backup file is damaged or incomplete. Try another copy of it.')
const number = (value: number): Bytes => {
  const bytes = new Uint8Array(4)
  new DataView(bytes.buffer).setUint32(0, value)
  return bytes
}
const join = (...parts: Bytes[]): Bytes => {
  const all = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let at = 0
  for (const part of parts) {
    all.set(part, at)
    at += part.length
  }
  return all
}
const encode = (value: unknown): Bytes => new TextEncoder().encode(JSON.stringify(value)) as Bytes
const hash = async (bytes: Bytes): Promise<Bytes> => new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
const equal = (a: Bytes, b: Bytes) => a.length === b.length && a.every((byte, index) => byte === b[index])
const toText = (bytes: Bytes) => btoa(String.fromCharCode(...bytes))
const fromText = (text: string): Bytes => Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0))

async function pump(bytes: Bytes, through: CompressionStream | DecompressionStream, most: number): Promise<Bytes> {
  const reader = (new Response(bytes).body as ReadableStream<Bytes>).pipeThrough(through).getReader()
  const parts: Bytes[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return join(...parts)
    size += value.length
    if (size > most) {
      await reader.cancel()
      throw damaged()
    }
    parts.push(value as Bytes)
  }
}

/** A password as the browser keeps it: usable for backups, but it cannot be read back. */
export type Secret = string | CryptoKey
/** The same letters can be typed in different ways on different keyboards. */
export const secretOf = (password: string) => crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveKey'])
async function keyOf(password: Secret, header: Header) {
  const secret = typeof password === 'string' ? await secretOf(password) : password
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: fromText(header.salt), iterations: header.iterations }, secret, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}
/** Every backup has its own salt and so its own key, which makes the position a safe one-time value. */
const cipher = (id: Bytes, index: number, last: boolean) => ({ name: 'AES-GCM', iv: join(new Uint8Array(8), number(index)), additionalData: join(id, number(index), new Uint8Array([last ? 1 : 0])) })

/** Writes a backup part by part. `readFile` returns null for a file that no longer exists. */
export async function seal(data: unknown, paths: string[], password: Secret, readFile: (path: string, index: number) => Promise<Blob | null>, created = new Date()): Promise<Blob> {
  const packed = typeof CompressionStream !== 'undefined'
  const header: Header = { created: created.toISOString(), salt: toText(crypto.getRandomValues(new Uint8Array(16))), iterations: ITERATIONS, packed }
  const text = encode(header)
  const start = join(MAGIC as Bytes, number(VERSION), number(text.length), text)
  const id = await hash(start)
  const key = await keyOf(password, header)
  const written: Blob[] = [new Blob([start, id])]
  const add = async (plain: Bytes, last = false) => {
    const part = new Uint8Array(await crypto.subtle.encrypt(cipher(id, written.length - 1, last), key, plain))
    if (part.length >= LAST) throw new UserError('This is too much for one backup.')
    written.push(new Blob([number(last ? part.length + LAST : part.length), await hash(part), part]))
  }
  const entries = encode(data)
  await add(packed ? await pump(entries, new CompressionStream('gzip'), Infinity) : entries)
  const files: FileEntry[] = []
  const missing: string[] = []
  for (const [index, path] of paths.entries()) {
    const file = await readFile(path, index)
    if (!file) {
      missing.push(path)
      continue
    }
    await add(new Uint8Array(await file.arrayBuffer()))
    files.push({ path, size: file.size })
  }
  await add(encode({ files, missing }), true)
  return new Blob(written, { type: TYPE })
}

const isHeader = (value: unknown): value is Header => {
  const { created, salt, iterations, packed } = (value ?? {}) as Partial<Record<keyof Header, unknown>>
  return typeof created === 'string' && !Number.isNaN(Date.parse(created)) && typeof salt === 'string' && /^[\w+/]{22}==$/.test(salt) && Number.isInteger(iterations) && (iterations as number) >= ITERATIONS && (iterations as number) <= MOST_ITERATIONS && typeof packed === 'boolean'
}

/** Checks the format, the version and that every byte is as it was written. Needs no password. */
export async function inspect(blob: Blob): Promise<Locked> {
  const read = async (from: number, to: number): Promise<Bytes> => {
    if (to > blob.size) throw damaged()
    return new Uint8Array(await blob.slice(from, to).arrayBuffer())
  }
  const long = async (from: number) => new DataView((await read(from, from + 4)).buffer).getUint32(0)
  const first = new Uint8Array(await blob.slice(0, MAGIC.length).arrayBuffer())
  if (!equal(first, MAGIC as Bytes)) {
    if (/^\s*\{/.test(new TextDecoder().decode(first))) throw new UserError('This is not an encrypted LIFEORA backup. If it holds classic entries, import it in the Review tab of the classic app.')
    throw new UserError('This is not a LIFEORA backup file.')
  }
  const version = await long(16)
  if (version > VERSION) throw new UserError('This backup was made by a newer version of LIFEORA. Update the app, then try again.')
  const length = await long(20)
  if (version < 1 || length > 10_000) throw damaged()
  let at = 24 + length
  const start = await read(0, at)
  const id = await hash(start)
  if (!equal(id, await read(at, at + HASH))) throw damaged()
  let header: unknown
  try {
    header = JSON.parse(new TextDecoder().decode(start.slice(24)))
  } catch {
    throw damaged()
  }
  if (!isHeader(header)) throw damaged()
  at += HASH
  const parts: Locked['parts'] = []
  for (let last = false; !last; ) {
    const size = await long(at)
    last = size >= LAST
    const from = at + 4 + HASH
    const to = from + (last ? size - LAST : size)
    if (to - from < TAG || !equal(await hash(await read(from, to)), await read(at + 4, from))) throw damaged()
    parts.push({ start: from, end: to })
    at = to
  }
  if (parts.length < 2 || at !== blob.size) throw damaged()
  return { blob, header, id, parts }
}

/** Unlocks a checked backup. */
export async function unlock({ blob, header, id, parts }: Locked, password: Secret): Promise<Unlocked> {
  const key = await keyOf(password, header)
  const open = async (index: number): Promise<Bytes> => {
    const part = parts[index]
    if (!part) throw damaged()
    return new Uint8Array(await crypto.subtle.decrypt(cipher(id, index, index === parts.length - 1), key, await blob.slice(part.start, part.end).arrayBuffer()))
  }
  let entries: Bytes
  try {
    entries = await open(0)
  } catch {
    throw new UserError('This password does not open the backup. Check it and try again.')
  }
  try {
    const parse = (bytes: Bytes) => JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) as unknown
    const { files, missing } = parse(await open(parts.length - 1)) as { files: FileEntry[]; missing: string[] }
    if (!Array.isArray(files) || !Array.isArray(missing) || files.length !== parts.length - 2 || files.some((file) => typeof file?.path !== 'string') || missing.some((path) => typeof path !== 'string')) throw damaged()
    const data = parse(header.packed ? await pump(entries, new DecompressionStream('gzip'), MOST_UNPACKED) : entries)
    const readFile = async (path: string) => {
      const index = files.findIndex((file) => file.path === path)
      try {
        const bytes = await open(index + 1)
        if (index < 0 || bytes.length !== files[index]?.size) throw damaged()
        return bytes
      } catch {
        throw damaged()
      }
    }
    return { created: header.created, data, files, missing, readFile }
  } catch {
    throw damaged()
  }
}
