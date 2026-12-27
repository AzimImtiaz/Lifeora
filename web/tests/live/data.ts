import type { SupabaseClient } from '@supabase/supabase-js'
import { createBackupApi } from '../../src/backup/api.ts'
import { inspect } from '../../src/backup/format.ts'
import { day, ROWS, type Ids } from '../db/rows.ts'
import type { Report } from './checks.ts'

/** Runs in Node and also inside the app's own page, so it uses nothing but a signed-in client. */
export interface Session {
  id: string
  client: SupabaseClient
}
/** What the first account made. Ids and paths are not secret, so another tab can use them to try to reach the entries. */
export interface Made {
  owner: string
  ids: Ids
  paths: string[]
  backup?: { blob: Blob; password: string }
}
const BUCKET = 'attachments'
const TEXT = 'LIFEORA live check'
const quiet = () => undefined
const said = (error: unknown) => (typeof error === 'object' && error !== null && 'message' in error ? String(error.message) : String(error)).slice(0, 200)
const need = <T>({ data, error }: { data: T | null; error: { message: string } | null }): T => {
  if (error) throw error
  return data as T
}
const stepper = (report: Report) => async (name: string, work: () => Promise<unknown>) => {
  try {
    const result = await work()
    report(name, result === true ? 'pass' : 'fail', result === true ? undefined : String(result))
    return result === true
  } catch (error) {
    report(name, 'fail', said(error))
    return false
  }
}
const file = () => new TextEncoder().encode(TEXT).buffer
const fails = async (work: Promise<unknown>, pattern: RegExp) => {
  try {
    await work
  } catch (error) {
    return pattern.test(said(error)) || said(error)
  }
  return 'It was accepted.'
}
/** Entries can only be made in an account that has none, so nobody's own data is ever touched. */
export async function isEmpty({ client }: Session) {
  const found = await Promise.all(Object.keys(ROWS).map(async (table) => need(await client.from(table).select('id').limit(1)).length))
  return found.every((count) => count === 0)
}

/** One entry in every table and real files, then a backup, a loss and a restore. Leaves the entries for the other account's attempts; `removeData` ends it. */
export async function checkData(session: Session, report: Report): Promise<Made | null> {
  const { client, id } = session
  const step = stepper(report)
  const files = client.storage.from(BUCKET)
  if (!(await step('The first test account is empty, so no real data can be touched', () => isEmpty(session)))) return null
  const made: Made = { owner: id, ids: { user: id }, paths: [] }
  const { ids, paths } = made
  const one = async (table: string, columns = '*') => need(await client.from(table).select(columns).eq('id', ids[table] ?? '').single()) as unknown as Record<string, unknown>

  const written = await step(`An entry is written in each of the ${Object.keys(ROWS).length} tables`, async () => {
    for (const [table, row] of Object.entries(ROWS)) {
      const values = row(ids)
      if (typeof values.path === 'string') {
        need(await files.upload(values.path, file()))
        paths.push(values.path)
      }
      try {
        ids[table] = (need(await client.from(table).insert(values).select('id').single()) as { id: string }).id
      } catch (error) {
        return `${table}: ${said(error)}`
      }
    }
    return true
  })
  if (!written) return made
  await step('Every entry is read back and belongs to this account', async () => {
    const wrong = await Promise.all(Object.keys(ROWS).map(async (table) => ((await one(table, 'user_id')).user_id === id ? '' : table)))
    return wrong.filter(Boolean).join(', ') || true
  })
  await step('Tasks: a change is saved', async () => {
    need(await client.from('tasks').update({ title: TEXT, priority: 'high' }).eq('id', ids.tasks ?? ''))
    return (await one('tasks')).title === TEXT
  })
  await step('Study: the summary counts the session', async () => {
    const rows = need(await client.from('study_history').select('*').limit(5)) as unknown[]
    return rows.length > 0 || 'The study summary is empty.'
  })
  await step('Tuition: a payment lowers what is owed and appears as income', async () => {
    const [due] = need(await client.from('tuition_due_status').select('*').eq('student_id', ids.students ?? '')) as { outstanding: number }[]
    const income = need(await client.from('transactions').select('amount, type').eq('tuition_payment_id', ids.tuition_payments ?? '')) as { amount: number; type: string }[]
    return (Number(due?.outstanding) === 3000 && Number(income[0]?.amount) === 2000 && income[0]?.type === 'income') || JSON.stringify({ due, income })
  })
  await step('Money: the budget counts the expense', async () => {
    const [budget] = need(await client.rpc('budget_status', { on_day: day })) as { spent: number }[]
    return Number(budget?.spent) === 800 || JSON.stringify(budget)
  })
  await step('Custom trackers: a wrong value is refused', async () => {
    const { error } = await client.from('tracker_records').insert({ tracker_id: ids.trackers, recorded_on: day, data: { [String(ids.tracker_fields)]: 'not a number' } })
    return error?.code === '23514' || said(error ?? 'It was accepted.')
  })

  const api = createBackupApi(client, id)
  const password = crypto.randomUUID()
  let blob = new Blob()
  let entries = 0
  const backed = await step('Backup: everything is read, encrypted and opened as a test', async () => {
    const result = await api.create(password, quiet)
    ;({ blob, entries } = result)
    made.backup = { blob, password }
    return (result.files === paths.length && result.missing === 0) || `${result.files} files, ${result.missing} missing`
  })
  if (!backed) return made
  const open = async () => api.open(await inspect(blob), password, quiet)
  await step('Backup: the file shows nothing of its content', async () => !(await blob.text()).includes(TEXT))
  await step('Backup: a wrong password is refused', async () => fails(inspect(blob).then((locked) => api.open(locked, 'wrong password', quiet)), /does not open/))
  await step('Backup: changed, cut and foreign files are refused', async () => {
    const bytes = new Uint8Array(await blob.arrayBuffer())
    const changed = bytes.slice()
    changed[Math.floor(bytes.length / 2)] = (changed[Math.floor(bytes.length / 2)] ?? 0) ^ 1
    for (const bad of [changed, bytes.slice(0, -10), new TextEncoder().encode('something else entirely')]) {
      const result = await fails(inspect(new Blob([bad])), /damaged|not a LIFEORA backup/)
      if (result !== true) return result
    }
    return true
  })
  await step('Restore: with everything still there, the preview adds nothing', async () => {
    const { total } = (await open()).plan
    return (total.add === 0 && total.changed === 0 && total.same === entries) || JSON.stringify(total)
  })
  await step('Restore: lost entries and files come back, newer changes stay', async () => {
    const [photo, attachment] = [String((await one('progress_photos')).path), String((await one('task_attachments')).path)]
    need(await client.from('projects').update({ name: 'Changed later' }).eq('id', ids.projects ?? ''))
    for (const table of ['subtasks', 'task_attachments', 'progress_photos', 'study_sessions', 'attendance', 'savings_entries', 'tracker_records', 'water_logs']) need(await client.from(table).delete().eq('id', ids[table] ?? ''))
    need(await files.remove([photo, attachment]))
    const opened = await open()
    // The session's topic goes with the session.
    if (opened.plan.total.add !== 9 || opened.plan.total.changed !== 1 || opened.plan.uploads.length !== 2) return JSON.stringify(opened.plan.total)
    if (need(await client.from('subtasks').select('id')).length) return 'The preview already added something.'
    if ((await api.restore(opened, false, quiet)) !== 9) return 'A different number was added.'
    paths.splice(0, paths.length, ...(await Promise.all(['progress_photos', 'task_attachments'].map(async (table) => String((await one(table)).path)))))
    for (const path of paths) if ((await need(await files.download(path)).text()) !== TEXT) return 'A file is different.'
    return (await one('projects')).name === 'Changed later' || 'The newer change was lost.'
  })
  await step('Restore: a second time adds no duplicates', async () => {
    const opened = await open()
    return (opened.plan.total.add === 0 && (await api.restore(opened, false, quiet)) === 0) || JSON.stringify(opened.plan.total)
  })
  await step('Restore: the database refuses to replace an entry that exists', async () => {
    const { error } = await client.rpc('restore_backup', { owner: id, entries: { projects: [{ id: ids.projects, name: 'Replaced' }] }, dry_run: false })
    return (error?.code === '23505' && (await one('projects')).name === 'Changed later') || said(error)
  })
  return made
}

/** Recurring payments, search, tracker summaries and the list of files. Removes the entries it adds itself. */
export async function checkFeatures({ client, id }: Session, { ids, paths }: Made, report: Report) {
  const step = stepper(report)
  await step('Trackers: the summary counts the record', async () => {
    const row = need(await client.from('tracker_status').select('records, last_on').eq('id', ids.trackers ?? '').single()) as { records: number; last_on: string }
    return (row.records === 1 && row.last_on === day) || JSON.stringify(row)
  })
  const name = `${TEXT} ${crypto.randomUUID()}`
  const item = await client.from('subscriptions').insert({ name, amount: 50, billing_period: 'monthly', billing_day: 31, next_due_on: '2026-01-31' }).select('id').single()
  const recurring = (item.data as { id: string } | null)?.id
  try {
    await step('Recurring: a payment is recorded once and moves to the end of a short month', async () => {
      if (!recurring) return said(item.error)
      const pay = { item: recurring, expected: '2026-01-31', paid_on: '2026-01-31' }
      const next = need(await client.rpc('record_recurring', pay)) as unknown
      if (next !== '2026-02-28') return `The next date is ${String(next)}.`
      if ((await client.rpc('record_recurring', pay)).error?.code !== '23514') return 'The same payment was recorded twice.'
      const after = need(await client.rpc('record_recurring', { ...pay, expected: next, paid_on: next })) as unknown
      const made = need(await client.from('transactions').select('id').eq('subscription_id', recurring)).length
      return (after === '2026-03-31' && made === 2) || JSON.stringify({ after, made })
    })
    await step('Search: finds an entry by its words, and nothing for other words', async () => {
      const found = need(await client.rpc('search_everything', { words: name })) as { id: string }[]
      const none = need(await client.rpc('search_everything', { words: crypto.randomUUID() })) as unknown[]
      return (found.some((entry) => entry.id === recurring) && none.length === 0) || JSON.stringify({ found: found.length, none: none.length })
    })
  } finally {
    if (recurring) {
      need(await client.from('transactions').delete().eq('subscription_id', recurring))
      need(await client.from('subscriptions').delete().eq('id', recurring))
    }
  }
  await step('Account: the list of files names exactly this account’s files', async () => {
    const listed = (need(await client.rpc('my_files')) as { path: string }[]).map((entry) => entry.path)
    return (listed.length === paths.length && listed.every((path) => path.startsWith(`${id}/`) && paths.includes(path))) || `${listed.length} files`
  })
}

/** Tries to reach the first account's entries as the second one. Every attempt has to fail. */
export async function checkIntruder(session: Session, { owner, ids, paths, backup }: Made, report: Report) {
  const { client, id } = session
  const step = stepper(report)
  if (id === owner) return report('A second account is signed in', 'fail', 'Both are the same account.')
  const tables = Object.keys(ROWS).filter((table) => ids[table])
  const each = async (work: (table: string, row: string) => Promise<boolean>) => (await Promise.all(tables.map(async (table) => ((await work(table, ids[table] ?? '')) ? '' : table)))).filter(Boolean).join(', ') || true
  await step('The other account cannot read any of these entries', () => each(async (table, row) => need(await client.from(table).select('id').eq('id', row)).length === 0))
  await step('The other account cannot change them', () => each(async (table, row) => need(await client.from(table).update({ updated_at: new Date().toISOString() }).eq('id', row).select('id')).length === 0))
  await step('The other account cannot delete them', () => each(async (table, row) => need(await client.from(table).delete().eq('id', row).select('id')).length === 0))
  await step('The other account cannot find them, list the files or record the payment', async () => {
    const found = need(await client.rpc('search_everything', { words: TEXT })) as { id: string }[]
    const listed = need(await client.rpc('my_files')) as { path: string }[]
    const summary = need(await client.from('tracker_status').select('id').eq('id', ids.trackers ?? ''))
    const { error } = await client.rpc('record_recurring', { item: ids.subscriptions, expected: day, paid_on: day })
    return (!found.some((entry) => Object.values(ids).includes(entry.id)) && !listed.some((entry) => paths.includes(entry.path)) && summary.length === 0 && error?.code === '23514') || said(error)
  })
  await step('The other account cannot write in the first one’s name', async () => (await client.from('tasks').insert({ title: 'x', user_id: owner })).error?.code === '42501')
  await step('The other account cannot attach entries to them', async () => (await client.from('subtasks').insert({ task_id: ids.tasks, title: 'x' })).error?.code === '23503')
  await step('The other account cannot restore in the first one’s name', async () => (await client.rpc('restore_backup', { owner, entries: {}, dry_run: true })).error?.code === '23514')
  await step('The other account cannot open, replace or delete the files', async () => {
    const files = client.storage.from(BUCKET)
    for (const path of paths) {
      if ((await files.download(path)).data) return 'A file was opened.'
      if (!(await files.upload(path, file(), { upsert: true })).error) return 'A file was replaced.'
      if ((await files.remove([path])).data?.length) return 'A file was deleted.'
    }
    return true
  })
  if (backup) await step('The other account cannot restore the first one’s backup', async () => fails(inspect(backup.blob).then((locked) => createBackupApi(client, id).open(locked, backup.password, quiet)), /belongs to another LIFEORA account/))
}

/** Checks that the entries survived the other account, then removes exactly what this check made. */
export async function removeData(session: Session, { ids, paths }: Made, report: Report) {
  const { client } = session
  const step = stepper(report)
  const tables = Object.keys(ROWS).filter((table) => ids[table])
  await step('Every entry and file is still there after the attempts', async () => {
    const gone = (await Promise.all(tables.map(async (table) => (need(await client.from(table).select('id').eq('id', ids[table] ?? '')).length ? '' : table)))).filter(Boolean)
    for (const path of paths) if (!(await client.storage.from(BUCKET).download(path)).data) gone.push('a file')
    return gone.join(', ') || true
  })
  await step('The test entries and files are removed again', async () => {
    for (const table of tables.reverse()) need(await client.from(table).delete().eq('id', ids[table] ?? ''))
    if (paths.length) need(await client.storage.from(BUCKET).remove(paths))
    return isEmpty(session)
  })
}
