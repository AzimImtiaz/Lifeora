import { parsePreferences, parseThemes } from '../appearance/preferences'
import { UserError } from '../lib/useRemote'
import type { Unlocked } from './format'
import { AREAS, COMPUTED, SETTINGS, TABLES, WITH_FILES, type Area } from './tables'

export type Row = Record<string, unknown> & { id: string }
export type Rows = Record<string, Row[]>
export interface Contents {
  /** The account the backup was made from. */
  account: string
  tables: Rows
  settings: Record<string, unknown>
}
export interface Counts {
  /** Not in the account yet. */
  add: number
  /** Already there, the same or changed since. Never touched. */
  same: number
  changed: number
  /** Cannot be added, because something it needs is missing. */
  leftOut: number
}
export interface Upload {
  from: string
  to: string
  type: string
}
export interface Plan {
  sameAccount: boolean
  entries: Rows
  areas: [area: Area, counts: Counts][]
  total: Counts
  uploads: Upload[]
  /** Used only when the person asks for it. */
  settings: Record<string, unknown>
  settingsUpload?: Upload
}

const DATA_VERSION = 1
/** Income from tuition is written by the database together with its payment, so only the payment is kept. */
export const isTuitionIncome = (table: string, row: Row) => table === 'transactions' && row.tuition_payment_id != null
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

/** A copy of a row that lacks some columns. */
export const without = (row: Row, columns: string[]) => Object.fromEntries(Object.entries(row).filter(([key]) => !columns.includes(key))) as Row
export const pack = (contents: Contents) => ({ version: DATA_VERSION, ...contents })

/** Checks what came out of a backup before anything uses it. */
export function readContents(data: unknown): Contents {
  const wrong = () => new UserError('This backup holds something LIFEORA cannot read. Nothing was changed.')
  if (!isObject(data) || typeof data.version !== 'number' || !isObject(data.tables) || !isObject(data.settings) || typeof data.account !== 'string' || !UUID.test(data.account)) throw wrong()
  const known = new Map(TABLES.map((table) => [table.name, table]))
  if (data.version > DATA_VERSION || Object.keys(data.tables).some((name) => !known.has(name))) throw new UserError('This backup was made by a newer version of LIFEORA. Update the app, then try again.')
  for (const [name, rows] of Object.entries(data.tables)) {
    if (!Array.isArray(rows)) throw wrong()
    const seen = new Set<unknown>()
    const refs = Object.keys(known.get(name)?.refs ?? {})
    for (const row of rows as unknown[]) {
      if (!isObject(row) || typeof row.id !== 'string' || !UUID.test(row.id) || seen.has(row.id)) throw wrong()
      if (refs.some((ref) => row[ref] != null && (typeof row[ref] !== 'string' || !UUID.test(row[ref])))) throw wrong()
      seen.add(row.id)
    }
  }
  return data as unknown as Contents
}

/** The same text always gives the same id, so a restore that is repeated never adds anything twice. */
async function idFrom(text: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))).slice(0, 16)
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x80
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

const sorted = (value: unknown): unknown => (Array.isArray(value) ? value.map(sorted) : isObject(value) ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, sorted(value[key])])) : value)
const IGNORED = ['id', 'path', 'created_at', 'updated_at', ...COMPUTED]
/** Compares what a person would see. A column that only one of them has came with a later version. */
const looksSame = (a: Row, b: Row) => Object.keys(a).every((key) => IGNORED.includes(key) || !(key in b) || JSON.stringify(sorted(a[key])) === JSON.stringify(sorted(b[key])))

/**
 * Works out what a restore would add. It never plans to change or remove anything in the account.
 * Entries of another account get new ids, because ids are unique across all users.
 */
export async function planRestore({ account, tables, settings }: Contents, { files }: Pick<Unlocked, 'files'>, current: Rows, userId: string): Promise<Plan> {
  const sameAccount = account === userId
  const fresh = new Map<string, string>()
  if (!sameAccount) await Promise.all(Object.values(tables).flat().map(async ({ id }) => fresh.set(id, await idFrom(`${userId} ${id}`))))
  const stored = new Set(files.map((file) => file.path))
  /** Per table: which entry now stands for the one in the backup, and how the account will look afterwards. */
  const now = new Map<string, Map<string, string>>()
  const after = new Map<string, Map<string, Row>>()
  const entries: Rows = {}
  const counts = Object.fromEntries(Object.keys(AREAS).map((area) => [area, { add: 0, same: 0, changed: 0, leftOut: 0 }])) as Record<Area, Counts>
  const uploads: Upload[] = []
  const copyOf = async (from: string, folder: string, type: string): Promise<Upload> => ({ from, to: `${userId}/${folder}/${await idFrom(`${userId} ${from}`)}`, type })

  for (const { name, area, refs = {}, once } of TABLES) {
    const ids = new Map<string, string>()
    const rows = new Map((current[name] ?? []).map((row) => [row.id, row]))
    now.set(name, ids)
    after.set(name, rows)
    const keyOf = (row: Row) => {
      if (!once || (name === 'meals' && row.planned_id == null)) return undefined
      return JSON.stringify(once.map((column) => (name === 'money_categories' && column === 'name' ? String(row.name).trim().toLowerCase() : (row[column] ?? null))))
    }
    const keys = new Map<string, Row>()
    const remember = (row: Row) => {
      const key = keyOf(row)
      if (key) keys.set(key, row)
    }
    rows.forEach(remember)
    const add: Row[] = []

    for (const saved of tables[name] ?? []) {
      if (isTuitionIncome(name, saved)) continue
      const row = without({ ...saved, id: fresh.get(saved.id) ?? saved.id }, COMPUTED)
      let complete = true
      for (const [column, [table, otherwise]] of Object.entries(refs)) {
        const old = row[column]
        if (typeof old !== 'string') continue
        const found = now.get(table)?.get(old) ?? (sameAccount && after.get(table)?.has(old) ? old : undefined)
        if (found) row[column] = found
        else if (otherwise === 'unlink') row[column] = null
        else complete = false
      }
      const linked = (table: string, column: string) => (typeof row[column] === 'string' ? after.get(table)?.get(row[column]) : undefined)
      // A linked entry may have been changed since the backup. These keep the pair valid.
      const chapter = name === 'study_plans' || name === 'study_sessions' ? linked('chapters', 'chapter_id') : undefined
      if (chapter) row.subject_id = chapter.subject_id
      const category = linked('money_categories', 'category_id')
      if (name === 'transactions' && category && category.type !== row.type) row.category_id = null
      if (name === 'budgets' && category && category.type !== 'expense') complete = false
      if (name === 'goals' && row.tracker_field_id != null && linked('tracker_fields', 'tracker_field_id')?.tracker_id !== row.tracker_id) complete = false
      if (name === 'tracker_records' && isObject(row.data)) {
        const fields = now.get('tracker_fields')
        row.data = Object.fromEntries(Object.entries(row.data).flatMap(([field, value]) => (fields?.has(field) ? [[fields.get(field), value]] : [])))
        // A field that became required since the backup would refuse this record.
        const data = row.data as Record<string, unknown>
        for (const field of after.get('tracker_fields')?.values() ?? []) if (field.tracker_id === row.tracker_id && field.required && !field.archived && (data[field.id] ?? '') === '') complete = false
      }

      const key = keyOf(row)
      const existing = rows.get(row.id) ?? (complete && key ? keys.get(key) : undefined)
      if (existing) {
        ids.set(saved.id, existing.id)
        counts[area][looksSame(row, existing) ? 'same' : 'changed']++
        continue
      }
      if (WITH_FILES.includes(name)) {
        if (typeof row.path !== 'string' || !stored.has(row.path)) complete = false
        else if (complete) {
          const upload = await copyOf(row.path, name === 'progress_photos' ? 'photos' : String(row.task_id), name === 'progress_photos' ? 'image/jpeg' : 'application/octet-stream')
          uploads.push(upload)
          row.path = upload.to
        }
      }
      if (!complete) {
        counts[area].leftOut++
        continue
      }
      ids.set(saved.id, row.id)
      rows.set(row.id, row)
      remember(row)
      add.push(row)
    }

    if (name === 'savings_entries') {
      // Withdrawals that the savings of today no longer cover would be refused.
      const sums = new Map<unknown, number>()
      for (const row of rows.values()) sums.set(row.savings_goal_id, (sums.get(row.savings_goal_id) ?? 0) + Math.round(Number(row.amount) * 100))
      const kept = add.filter((row) => (sums.get(row.savings_goal_id) ?? 0) >= 0)
      counts[area].leftOut += add.length - kept.length
      add.splice(0, add.length, ...kept)
    }
    counts[area].add += add.length
    if (add.length) entries[name] = add
  }

  const areas = (Object.entries(counts) as [Area, Counts][]).filter(([, { add, same, changed, leftOut }]) => add + same + changed + leftOut)
  const total = areas.reduce((sum, [, part]) => ({ add: sum.add + part.add, same: sum.same + part.same, changed: sum.changed + part.changed, leftOut: sum.leftOut + part.leftOut }), { add: 0, same: 0, changed: 0, leftOut: 0 })
  const chosen = Object.fromEntries(Object.entries(settings).filter(([key]) => SETTINGS.includes(key)))
  const look = parsePreferences(chosen.appearance)
  const settingsUpload = look.image && stored.has(look.image) ? await copyOf(look.image, 'background', 'image/jpeg') : undefined
  if (chosen.appearance !== undefined) chosen.appearance = isObject(chosen.appearance) && Object.keys(chosen.appearance).length ? { ...look, image: settingsUpload?.to ?? null } : {}
  if (chosen.saved_themes !== undefined) chosen.saved_themes = parseThemes(chosen.saved_themes)
  return { sameAccount, entries, areas, total, uploads, settings: chosen, settingsUpload }
}
