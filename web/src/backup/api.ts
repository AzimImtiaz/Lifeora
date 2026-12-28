import type { SupabaseClient } from '@supabase/supabase-js'
import { parsePreferences } from '../appearance/preferences'
import { all, check, type Answer } from '../lib/database'
import { UserError } from '../lib/useRemote'
import { inspect, seal, unlock, type Secret, type Unlocked } from './format'
import { isTuitionIncome, pack, planRestore, readContents, without, type Contents, type Plan, type Row, type Rows, type Upload } from './plan'
import { COMPUTED, SETTINGS, TABLES, WITH_FILES } from './tables'

const BUCKET = 'attachments'
const AT_ONCE = 6
const UNREACHABLE = 'LIFEORA could not reach the server. Check your connection and try again.'

export interface Made {
  blob: Blob
  created: Date
  entries: number
  files: number
  /** Files that were already gone and so are not in the backup. */
  missing: number
}
export interface Opened {
  backup: Unlocked
  contents: Contents
  plan: Plan
}
type Tell = (step: string) => void

/** Makes and restores backups. Where the file comes from or goes to does not matter here. */
export function createBackupApi(client: SupabaseClient, userId: string) {
  const storage = client.storage.from(BUCKET)

  async function readRows(tell: Tell): Promise<Rows> {
    const rows: Rows = {}
    let done = 0
    const waiting = TABLES.map((table) => table.name)
    const work = async () => {
      for (let name = waiting.shift(); name; name = waiting.shift()) {
        const table = name
        const found = await all<Row>((from, to) => client.from(table).select('*').eq('user_id', userId).order('id').range(from, to))
        rows[table] = found.filter((row) => !isTuitionIncome(table, row)).map((row) => without(row, COMPUTED))
        tell(`Reading entries, ${++done} of ${TABLES.length}`)
      }
    }
    await Promise.all(Array.from({ length: AT_ONCE }, work))
    return rows
  }

  /** All columns are asked for, so a database without the newest one still answers. */
  async function readSettings(): Promise<Record<string, unknown>> {
    const profile = check(await client.from('profiles').select('*').eq('user_id', userId).single()) as Record<string, unknown>
    return Object.fromEntries(Object.entries(profile).filter(([name]) => SETTINGS.includes(name)))
  }

  async function readFile(path: string): Promise<Blob | null> {
    const { data, error } = await storage.download(path)
    if (data) return data
    // Only a file that is really gone may be skipped. Any other problem stops the backup, so it is never incomplete without a word.
    if ('statusCode' in error && error.statusCode === '404') return null
    if (/not.?found/i.test(error.message)) return null
    throw new UserError('A file could not be read, so no backup was made. Check your connection and try again.')
  }

  const plan = async (backup: Unlocked, contents: Contents, tell: Tell) => planRestore(contents, backup, await readRows(tell), userId)

  async function send({ entries, settings }: Plan, withSettings: boolean, dryRun: boolean) {
    const answer = (await client.rpc('restore_backup', { owner: userId, entries, settings: withSettings ? settings : null, dry_run: dryRun })) as Answer<number>
    if (answer.error?.code === 'PGRST202') throw new UserError('Restoring is not set up in this LIFEORA database yet. Its owner needs to apply the latest migration.')
    if (answer.error?.code === '57014') throw new UserError('The restore took too long, so nothing was added. Try again at a quieter time.')
    return check(answer, 'Your entries changed in the meantime, so nothing was added. Open the backup again to see the new preview.')
  }

  return {
    /** Everything as readable text, for use in other programs. It is not encrypted and cannot be restored. */
    async readable(tell: Tell): Promise<string> {
      const profile = await readSettings()
      return JSON.stringify({ app: 'LIFEORA', exported_at: new Date().toISOString(), profile, ...(await readRows(tell)) }, null, 2)
    },

    /** Reads everything, encrypts it on this device, and opens the result once to be sure that it works. */
    async create(password: Secret, tell: Tell): Promise<Made> {
      const profile = await readSettings()
      const tables = await readRows(tell)
      const image = parsePreferences(profile.appearance).image
      const paths = [...WITH_FILES.flatMap((name) => (tables[name] ?? []).map((row) => String(row.path))), ...(image ? [image] : []), ...(typeof profile.avatar_path === 'string' ? [profile.avatar_path] : [])]
      tell('Encrypting')
      const created = new Date()
      const blob = await seal(pack({ account: userId, tables, settings: profile }), paths, password, (path, index) => {
        tell(`Adding files, ${index + 1} of ${paths.length}`)
        return readFile(path)
      }, created)
      tell('Checking the backup')
      const { data, files, missing } = await unlock(await inspect(blob), password)
      return { blob, created, entries: Object.values(readContents(data).tables).flat().length, files: files.length, missing: missing.length }
    },

    /** Opens a checked file and works out what a restore would do. Changes nothing: the database tries it and takes it back. */
    async open(locked: Awaited<ReturnType<typeof inspect>>, password: string, tell: Tell): Promise<Opened> {
      tell('Opening the backup')
      const backup = await unlock(locked, password)
      const contents = readContents(backup.data)
      if (contents.account !== userId) throw new UserError('This backup belongs to another LIFEORA account, so it cannot be restored here. Sign in with the account it was made from.')
      const found = await plan(backup, contents, tell)
      tell('Testing the restore')
      await send(found, false, true)
      return { backup, contents, plan: found }
    },

    /** Files go first and entries last, in one step. So at any moment either everything is there or no entry is. */
    async restore({ backup, plan: found }: Opened, withSettings: boolean, tell: Tell): Promise<number> {
      const uploads: Upload[] = [...found.uploads, ...(withSettings ? found.settingsUploads : [])]
      const added: string[] = []
      const undo = async () => {
        if (!added.length) return
        // Another tab may have restored the same backup meanwhile and use these files now. A file that stays behind is private, and the next attempt uses it again.
        try {
          const [profile, ...rows] = await Promise.all([client.from('profiles').select('*').eq('user_id', userId).single(), ...WITH_FILES.map((name) => all<{ path: string }>((from, to) => client.from(name).select('path').order('id').range(from, to)))])
          const { appearance, avatar_path } = check(profile) as Record<string, unknown>
          const used = new Set([parsePreferences(appearance).image, avatar_path, ...rows.flat().map((row) => row.path)])
          const unused = added.filter((path) => !used.has(path))
          if (unused.length) await storage.remove(unused)
        } catch {
          // Nothing is removed when it is not certain.
        }
      }
      try {
        for (const [index, { from, to, type }] of uploads.entries()) {
          tell(`Restoring files, ${index + 1} of ${uploads.length}`)
          const { error } = await storage.upload(to, await backup.readFile(from), { contentType: type })
          if (!error) added.push(to)
          // It is there from an attempt that was interrupted. Its name comes from its origin, so it is the same file.
          else if (!('statusCode' in error && error.statusCode === '409') && !/already exists/i.test(error.message)) throw new UserError('A file could not be saved, so nothing was added. Check your connection and try again.')
        }
      } catch (error) {
        await undo()
        throw error
      }
      tell('Adding entries')
      try {
        return await send(found, withSettings, false)
      } catch (error) {
        if (!(error instanceof UserError) || error.message !== UNREACHABLE) {
          await undo()
          throw error
        }
        // The answer got lost, but the work may be done. One entry shows it, because all of them are added together.
        const [name, rows] = Object.entries(found.entries)[0] ?? []
        const look = name && rows?.[0] ? await client.from(name).select('id').eq('id', rows[0].id) : null
        if (look?.data?.length) return found.total.add
        if (look?.data) {
          await undo()
          throw error
        }
        throw new UserError('The connection was lost. Either everything was restored or nothing was. Open the backup again to see which.')
      }
    },
  }
}
export type BackupApi = ReturnType<typeof createBackupApi>
