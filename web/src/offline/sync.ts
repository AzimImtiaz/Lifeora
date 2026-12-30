import { TABLES, WITH_FILES, type Area } from '../backup/tables'
import { check } from '../lib/database'
import { UserError } from '../lib/useRemote'
import { parsePreferences } from '../appearance/preferences'
import { keyOf, type Change, type Row } from './engine'
import { isFile, type Kept, type Problem, type Renamed, type Step } from './kept'

/** Sends one request to the real server, signed in. Throws when there is no answer. */
export type Send = (method: string, path: string, options?: { body?: BodyInit; headers?: Record<string, string> }) => Promise<Response>

/** Stops the sending. Everything that is left waits for the next attempt. */
export class Later extends Error {}

export const COPIED = [...TABLES.map((table) => table.name), 'study_timers', 'profiles']
/** Differences here say nothing about what a person wrote. */
const OWN = ['user_id', 'created_at', 'updated_at', 'category_type']
const ONCE: Record<string, string[]> = { ...Object.fromEntries(TABLES.flatMap(({ name, once }) => (once ? [[name, once]] : []))), study_timers: ['user_id'] }
const PAGE = 1000
const AT_ONCE = 6
const FILES = 'storage/v1/object/attachments'
/** What the files on this device may take together. */
const FILE_SPACE = 200 * 1024 * 1024
/** Pictures are made smaller before they are saved, to about this. */
const PICTURE = 700 * 1024

const sorted = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(sorted)
    : value && typeof value === 'object'
      ? Object.fromEntries(
          Object.entries(value)
            .sort(([a], [b]) => (a < b ? -1 : 1))
            .map(([k, v]) => [k, sorted(v)]),
        )
      : value
const same = (a: unknown, b: unknown) => JSON.stringify(sorted(a ?? null)) === JSON.stringify(sorted(b ?? null))
const differing = (a: Row, b: Row, among = Object.keys(a)) => among.filter((column) => !OWN.includes(column) && !same(a[column], b[column]))
const pick = (row: Row, columns: string[]) => Object.fromEntries(columns.map((column) => [column, row[column] ?? null]))
/** What was changed by this step. */
export const changed = ({ old, new: next }: Change) => differing(next ?? {}, old ?? {})

const query = (values: Row) =>
  Object.entries(values)
    .map(([column, value]) => `${column}=${value === null || value === undefined ? 'is.null' : `eq.${encodeURIComponent(String(value))}`}`)
    .join('&')
const encodePath = (path: string) => path.split('/').map(encodeURIComponent).join('/')

async function json<T>(response: Response): Promise<T> {
  if (response.ok) return (response.status === 204 ? null : await response.json()) as T
  const error = (await response.json().catch(() => ({}))) as { code?: string; message?: string }
  // Only what the database says about the entry itself is final. No sign-in, a busy server or one that is being changed: later.
  if (!/^(22|23)|^42501$/.test(error.code ?? '')) throw new Later(`${response.status} ${error.code ?? ''}`)
  throw Object.assign(new Error(error.message), { code: error.code })
}
const reason = (error: unknown) => {
  try {
    check({ data: null, error: error as { code: string; message: string } })
  } catch (text) {
    if (text instanceof UserError && (error as { code?: string }).code !== '42501') return text.message
  }
  return 'The account did not accept it.'
}

const rest = (send: Send) => ({
  find: async (table: string, by: Row) => (await json<Row[]>(await send('GET', `rest/v1/${table}?select=*&${query(by)}`)))[0],
  insert: async (table: string, row: Row) => void (await json(await send('POST', `rest/v1/${table}`, { body: JSON.stringify(row), headers: { prefer: 'return=minimal' } }))),
  /** Only if the row is still the one that was looked at. False if it changed in that moment. */
  update: async (table: string, row: Row, values: Row) =>
    (await json<Row[]>(await send('PATCH', `rest/v1/${table}?${query({ [keyOf(table)]: row[keyOf(table)], updated_at: row.updated_at })}`, { body: JSON.stringify(values), headers: { prefer: 'return=representation' } }))).length > 0,
  remove: async (table: string, row: Row) =>
    (await json<Row[]>(await send('DELETE', `rest/v1/${table}?${query({ [keyOf(table)]: row[keyOf(table)], updated_at: row.updated_at })}`, { headers: { prefer: 'return=representation' } }))).length > 0,
})
const toSend = (row: Row) => Object.fromEntries(Object.entries(row).filter(([column]) => !['updated_at', 'category_type'].includes(column)))

/** Sends one change. Returns the questions that are open afterwards. */
async function deliver(step: Change & { at: number }, send: Send, problems: Problem[], renamed: Renamed): Promise<Problem[]> {
  const api = rest(send)
  const { table } = step
  const row = (step.new ?? step.old) as Row
  const key = String(row[keyOf(table)])
  const id = `${table}:${key}`
  const others = problems.filter((problem) => problem.id !== id)
  const open = problems.find((problem) => problem.id === id)
  const ask = (problem: Pick<Problem, 'kind' | 'mine' | 'theirs' | 'message'>, name = key) => [
    ...problems.filter((one) => one.id !== `${table}:${name}`),
    { id: `${table}:${name}`, table, key: name, row: { ...row, [keyOf(table)]: name }, at: step.at, ...problem },
  ]

  if (step.op === 'INSERT') {
    try {
      await api.insert(table, toSend(row))
      return others
    } catch (error) {
      if (error instanceof Later || !(error as { code?: string }).code) throw error
      if ((error as { code?: string }).code === '23505') {
        // It arrived the first time, only the answer had not.
        if (await api.find(table, { [keyOf(table)]: key })) return others
        const once = ONCE[table]
        const twin = once && (await api.find(table, pick(row, once)))
        if (twin) {
          const other = String(twin.id)
          renamed[key] = other
          const columns = differing(row, twin).filter((column) => column !== 'id')
          return columns.length ? ask({ kind: 'changed', mine: pick(row, columns), theirs: pick(twin, columns), message: 'The account already has this entry, with other details.' }, other) : others
        }
      }
      return ask({ kind: 'refused', mine: row, theirs: {}, message: reason(error) })
    }
  }

  if (step.op === 'UPDATE') {
    const columns = changed(step)
    if (!columns.length) return problems
    const mine = pick(row, columns)
    // The rest of a change that is already in question belongs to the same question.
    if (open) return [...others, { ...open, mine: { ...open.mine, ...mine }, row, at: step.at }]
    for (let attempt = 0; attempt < 3; attempt++) {
      const now = await api.find(table, { [keyOf(table)]: key })
      if (!now) return ask({ kind: 'gone', mine, theirs: {}, message: 'This entry was deleted on another device.' })
      const missing = columns.filter((column) => !same(now[column], row[column]))
      if (!missing.length) return problems
      const contested = missing.filter((column) => !same(now[column], step.old?.[column]))
      if (contested.length) return ask({ kind: 'changed', mine, theirs: pick(now, columns), message: 'This entry was changed on another device too.' })
      try {
        if (await api.update(table, now, pick(row, missing))) return problems
      } catch (error) {
        if (error instanceof Later || !(error as { code?: string }).code) throw error
        return ask({ kind: 'refused', mine, theirs: pick(now, columns), message: reason(error) })
      }
    }
    throw new Later('The entry keeps changing')
  }

  for (let attempt = 0; attempt < 3; attempt++) {
    const now = await api.find(table, { [keyOf(table)]: key })
    if (!now) return others
    const columns = differing(row, now)
    if (columns.length || open) return ask({ kind: 'removed', mine: {}, theirs: pick(now, columns), message: 'You deleted this entry here, but it was changed on another device.' })
    try {
      if (await api.remove(table, now)) return others
    } catch (error) {
      if (error instanceof Later || !(error as { code?: string }).code) throw error
      return ask({ kind: 'refused', mine: {}, theirs: {}, message: reason(error) })
    }
  }
  throw new Later('The entry keeps changing')
}

const pathsIn = (table: string, rows: Row[]) => (table === 'profiles' ? rows.flatMap((row) => [row.avatar_path, parsePreferences(row.appearance).image]) : rows.map((row) => row.path)).filter((path) => typeof path === 'string')

async function deliverFile(step: Extract<Step, { file: string }>, send: Send, kept: Kept) {
  const path = `${FILES}/${encodePath(step.path)}`
  if (step.file === 'add') {
    const file = await kept.readFile(step.path)
    // It was removed again before it could be sent.
    if (!file) return
    const response = await send('POST', path, { body: file.bytes, headers: { 'content-type': step.type ?? file.type } })
    if (response.ok) return
    const { statusCode, message = '' } = (await response.json().catch(() => ({}))) as { statusCode?: string; message?: string }
    if (statusCode === '409' || /already exists/i.test(message)) return
    throw new Later(`file ${response.status}`)
  }
  // Entries go first. If one that shows this file is still in the account, the file stays with it.
  for (const table of [...WITH_FILES, 'profiles']) {
    const rows = await json<Row[]>(await send('GET', `rest/v1/${table}?select=*${table === 'profiles' ? '' : `&${query({ path: step.path })}`}`))
    if (pathsIn(table, rows).includes(step.path)) return
  }
  const response = await send('DELETE', FILES, { body: JSON.stringify({ prefixes: [step.path] }), headers: { 'content-type': 'application/json' } })
  if (!response.ok) throw new Later(`file ${response.status}`)
}

/**
 * Sends everything that waits, in the order it was made. Files are removed last.
 * Each step can be repeated without harm, in case the app is closed between the sending and the note that it was sent.
 */
export async function sendSteps(kept: Kept, send: Send, onStep: () => Promise<void>): Promise<void> {
  for (;;) {
    const steps = await kept.steps()
    const removes = (step: Step) => isFile(step) && step.file === 'remove'
    const round = steps.some((step) => !removes(step)) ? steps.filter((step) => !removes(step)) : steps
    if (!round.length) return
    for (const original of round) {
      const renamed = await kept.renamed()
      if (isFile(original)) {
        await deliverFile(original, send, kept)
        await kept.endStep(original.id)
      } else {
        const text = Object.entries(renamed).reduce((all, [from, to]) => all.replaceAll(from, to), JSON.stringify(original))
        const problems = await deliver(JSON.parse(text) as Change & { at: number }, send, await kept.problems(), renamed)
        await kept.endStep(original.id, problems, renamed)
      }
      await onStep()
    }
  }
}

/** Ends an open question the way the person decided. Throws if the account says no. */
export async function settle(problem: Problem, choice: 'mine' | 'theirs', send: Send, kept: Kept) {
  const api = rest(send)
  const by = { [keyOf(problem.table)]: problem.key }
  try {
    if (choice === 'mine') {
      const now = await api.find(problem.table, by)
      if (problem.kind === 'removed') {
        if (now && !(await api.remove(problem.table, now))) throw new Later('changed')
      } else if (!now) await api.insert(problem.table, toSend(problem.row))
      else if (!(await api.update(problem.table, now, toSend(problem.mine)))) throw new Later('changed')
    }
  } catch (error) {
    if (error instanceof Later || !(error as { code?: string }).code) throw new UserError('LIFEORA could not reach the server. Check your connection and try again.')
    throw new UserError(reason(error))
  }
  await kept.saveProblems((await kept.problems()).filter((one) => one.id !== problem.id))
}

/** Everything that changes in the account together with one of these tables. */
export function touched(table: string): string[] {
  const all = new Set([table])
  for (const { name, refs } of TABLES) if (Object.values(refs ?? {}).some(([to]) => all.has(to))) all.add(name)
  // A class can complete or reopen a round, and its fee follows.
  if (all.has('attendance')) all.add('tuition_dues')
  if (all.has('tuition_payments')) all.add('transactions')
  return [...all]
}
const AREA_OF: Record<string, Area[]> = { save_study_session: ['study'], save_exam: ['study'], save_workout: ['fitness'], save_workout_plan: ['fitness'], record_recurring: ['money'], charge_monthly_fees: ['tuition'] }
export const touchedBy = (call: string) => {
  const areas = AREA_OF[call]
  return areas ? [...TABLES.filter(({ area }) => areas.includes(area)).map(({ name }) => name), 'study_timers'] : COPIED
}

/** Reads whole tables from the account. A table that this server does not have yet is left out. */
export async function readTables(names: string[], send: Send): Promise<Record<string, Row[]>> {
  const waiting = [...names]
  const found: Record<string, Row[]> = {}
  const work = async () => {
    for (let table = waiting.shift(); table; table = waiting.shift()) {
      const rows: Row[] = []
      for (;;) {
        const response = await send('GET', `rest/v1/${table}?select=*&order=${keyOf(table)}.asc&offset=${rows.length}&limit=${PAGE}`)
        if (response.status === 404) break
        if (!response.ok) throw new Later(`${table} ${response.status}`)
        const part = (await response.json()) as Row[]
        rows.push(...part)
        if (part.length < PAGE) {
          found[table] = rows
          break
        }
      }
    }
  }
  await Promise.all(Array.from({ length: AT_ONCE }, work))
  return found
}

/** Brings the person's files to this device, newest first, as far as there is space, and drops those that are gone. */
export async function copyFiles(tables: Record<string, Row[]>, kept: Kept, send: Send, goOn: () => boolean) {
  const profiles = pathsIn('profiles', tables.profiles ?? []).map((path) => ({ path, size: PICTURE, at: '~' }))
  const rows = WITH_FILES.flatMap((table) => (tables[table] ?? []).map((row) => ({ path: String(row.path), size: Number(row.size_bytes ?? PICTURE), at: String(row.created_at) })))
  const wanted: string[] = []
  let space = FILE_SPACE
  for (const { path, size } of [...profiles, ...rows].sort((a, b) => (a.at < b.at ? 1 : -1))) {
    if (size > space) continue
    space -= size
    wanted.push(path)
  }
  const here = await kept.files()
  const needed = new Set([...wanted, ...(await kept.steps()).filter(isFile).map((step) => step.path)])
  await kept.dropFiles([...here].filter((path) => !needed.has(path)))
  for (const path of wanted) {
    if (here.has(path)) continue
    if (!goOn()) return
    const response = await send('GET', `${FILES}/${encodePath(path)}`)
    if (response.ok) await kept.keepFile(path, await response.arrayBuffer(), response.headers.get('content-type') ?? 'application/octet-stream')
  }
}
