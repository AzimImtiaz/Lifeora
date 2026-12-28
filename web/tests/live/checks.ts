import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { SupabaseClient } from '@supabase/supabase-js'
import { DEFAULTS, type Preferences } from '../../src/appearance/preferences.ts'
import { createAppearanceApi } from '../../src/appearance/store.ts'
import { checkData, checkFeatures, checkIntruder, removeData } from './data.ts'

const MIGRATIONS = resolve(import.meta.dirname, '../../../supabase/migrations')
const BUCKET = 'attachments'
/** The smallest useful JPEG start and end. Only the app looks inside pictures, not the storage. */
const PICTURE = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 2, 0xff, 0xd9])

export type Outcome = 'pass' | 'fail' | 'unclear'
export type Report = (name: string, outcome: Outcome, detail?: string) => void
export interface Target {
  url: string
  key: string
  /** A new client that remembers nothing, like a separate device. */
  connect: () => Promise<SupabaseClient>
  fetch: typeof fetch
}
export interface Login {
  email: string
  password: string
}

/** Everything the migrations leave behind. */
export function schema() {
  const sql = readdirSync(MIGRATIONS).sort().map((file) => readFileSync(resolve(MIGRATIONS, file), 'utf8')).join('\n')
  const all = (pattern: RegExp) => [...new Set([...sql.matchAll(pattern)].map(([, name = '']) => name))]
  return { tables: all(/create table public\.(\w+)/g), views: all(/create view public\.(\w+)/g) }
}

const said = (error: unknown) => (error instanceof Error || (typeof error === 'object' && error !== null && 'message' in error) ? String((error as { message: unknown }).message) : String(error)).slice(0, 160)

/** Needs no account. Changes nothing. */
export async function checkSetup({ url, key, connect, fetch }: Target, report: Report) {
  const settings = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } })
  if (settings.ok) {
    const { external, mailer_autoconfirm, disable_signup } = (await settings.json()) as { external?: Record<string, boolean>; mailer_autoconfirm?: boolean; disable_signup?: boolean }
    report('Email sign-in is on', external?.email ? 'pass' : 'fail')
    report('New accounts must confirm their email', mailer_autoconfirm === false ? 'pass' : 'fail')
    report('Anonymous sign-in is off', external?.anonymous_users ? 'fail' : 'pass')
    report('Sign-up is open', disable_signup ? 'unclear' : 'pass', disable_signup ? 'New people cannot create accounts.' : undefined)
  } else report('Project answers with this address and key', 'fail', `The sign-in service answered ${settings.status}.`)

  const visitor = await connect()
  const { tables, views } = schema()
  const missing: string[] = []
  const open: string[] = []
  const unclear: string[] = []
  await Promise.all(
    [...tables, ...views].map(async (name) => {
      const { error } = await visitor.from(name).select('*').limit(1)
      if (!error) open.push(name)
      else if (['42P01', 'PGRST205'].includes(error.code)) missing.push(name)
      else if (error.code !== '42501') unclear.push(`${name} (${error.code || said(error)})`)
    }),
  )
  report(`All ${tables.length} tables and ${views.length} views exist`, missing.length ? 'fail' : unclear.length ? 'unclear' : 'pass', [...missing, ...unclear].join(', ') || undefined)
  report('Visitors without an account can read none of them', open.length ? 'fail' : missing.length || unclear.length ? 'unclear' : 'pass', open.join(', ') || undefined)

  // PostgreSQL looks up the columns before the permission, so the refusal shows that they exist.
  const { error } = await visitor.from('profiles').select('appearance, saved_themes').limit(1)
  report('The appearance migration is applied', error?.code === '42501' ? 'pass' : error?.code === '42703' ? 'fail' : 'unclear', error?.code === '42501' ? undefined : said(error))
  // A refusal shows that the function is there and closed to visitors. Without values it would change nothing anyway.
  const restore = (await visitor.rpc('restore_backup', { owner: crypto.randomUUID(), entries: {} })).error
  report('The backup migration is applied', restore?.code === '42501' ? 'pass' : 'fail', restore?.code === '42501' ? undefined : restore ? said(restore) : 'Visitors can call it.')
  const wipe = (await visitor.rpc('delete_my_data')).error
  report('The migration for deleting all data is applied', wipe?.code === '42501' ? 'pass' : 'fail', wipe?.code === '42501' ? undefined : wipe ? said(wipe) : 'Visitors can call it.')
}

/** Uses two test accounts. Puts the first one's look back and removes the entries and files it adds. */
export async function checkAccounts({ url, connect }: Target, [first, second]: [Login, Login], report: Report) {
  const step = async (name: string, work: () => Promise<boolean | string>) => {
    try {
      const result = await work()
      report(name, result === true ? 'pass' : 'fail', typeof result === 'string' ? result : undefined)
      return result === true
    } catch (error) {
      report(name, 'fail', said(error))
      return false
    }
  }
  const enter = async (login: Login) => {
    const client = await connect()
    const { data, error } = await client.auth.signInWithPassword(login)
    if (error) throw new Error(`${error.code ?? 'error'}: ${said(error)}`)
    return { client, id: data.user.id }
  }

  await step('A wrong password is refused', async () => (await (await connect()).auth.signInWithPassword({ email: first.email, password: crypto.randomUUID() })).error?.code === 'invalid_credentials')
  let desktop: Awaited<ReturnType<typeof enter>>, phone: typeof desktop, other: typeof desktop
  try {
    ;[desktop, phone, other] = [await enter(first), await enter(first), await enter(second)]
  } catch (error) {
    return report('Both test accounts can sign in', 'fail', said(error))
  }
  if (desktop.id === other.id) return report('Both test accounts can sign in', 'fail', 'Use two different accounts.')
  report('Both test accounts can sign in, one on two devices', 'pass')

  const { id, client } = desktop
  const profile = () => client.from('profiles').select('appearance, saved_themes').eq('user_id', id).single()
  const before = await profile()
  if (before.error) return report('The profile was created at sign-up', 'fail', said(before.error))
  report('The profile was created at sign-up', 'pass')

  const [onDesktop, onPhone] = [createAppearanceApi(client, id), createAppearanceApi(phone.client, id)]
  const look: Preferences = { ...DEFAULTS, theme: 'midnight', accent: 'custom', customAccent: `#${crypto.randomUUID().slice(0, 6)}`, bodyFont: 'bahnschrift', fontWidth: 'condensed', textSize: 'large', background: 'aurora' }
  const themes = [{ name: 'Live check', look }]
  const same = (found: Awaited<ReturnType<typeof onDesktop.load>>) => JSON.stringify([found?.prefs, found?.themes]) === JSON.stringify([look, themes]) || 'The look that came back is different.'
  let path = ''
  try {
    await step('A look with Bahnschrift is saved', async () => {
      await onDesktop.save({ prefs: look, themes })
      return same(await onDesktop.load())
    })
    await step('The second device gets the same look and saved theme', async () => same(await onPhone.load()))
    await step('It is still there after signing out and in', async () => {
      const { error } = await phone.client.auth.signOut({ scope: 'local' })
      if (error) throw error
      const again = await enter(first)
      return same(await createAppearanceApi(again.client, id).load())
    })
    await step('A damaged look is refused by the database', async () => (await client.from('profiles').update({ appearance: [] }).eq('user_id', id)).error?.code === '23514')

    await step('Someone else cannot read this profile', async () => {
      const { data, error } = await other.client.from('profiles').select('user_id').eq('user_id', id)
      if (error) throw error
      return data.length === 0
    })
    await step('Someone else cannot change it', async () => {
      const { data } = await other.client.from('profiles').update({ appearance: {} }).eq('user_id', id).select('user_id')
      return !data?.length && same(await onDesktop.load())
    })
    await step('No table shows another person’s rows', async () => {
      const leaks = await Promise.all(
        schema().tables.map(async (name) => {
          const { data, error } = await other.client.from(name).select('user_id').neq('user_id', other.id).limit(1)
          return error ? `${name}: ${said(error)}` : data.length ? name : ''
        }),
      )
      return leaks.filter(Boolean).join(', ') || true
    })

    const uploaded = await step('A background image is stored', async () => {
      path = await onDesktop.addImage(new Blob([PICTURE], { type: 'image/jpeg' }))
      return true
    })
    if (uploaded) {
      const read = async (from: SupabaseClient) => {
        const { data } = await from.storage.from(BUCKET).download(path)
        return data ? new Uint8Array(await data.arrayBuffer()) : null
      }
      await step('It comes back unchanged', async () => String(await read(client)) === String(PICTURE))
      await step('Someone else cannot open it', async () => (await read(other.client)) === null)
      await step('It has no public address', async () => !(await fetch(`${url}/storage/v1/object/public/${BUCKET}/${path}`)).ok)
      await step('Someone else cannot delete it', async () => {
        await other.client.storage.from(BUCKET).remove([path])
        return (await read(client)) !== null
      })
      await step('Someone else cannot add files to this folder', async () => {
        const wrong = `${id}/background/${crypto.randomUUID()}`
        const { error } = await other.client.storage.from(BUCKET).upload(wrong, PICTURE, { contentType: 'image/jpeg' })
        if (!error) await client.storage.from(BUCKET).remove([wrong])
        return error !== null
      })
      await step('Its owner can delete it', async () => {
        await onDesktop.removeImage(path)
        const gone = (await read(client)) === null
        if (gone) path = ''
        return gone
      })
    }
  } finally {
    if (path) await client.storage.from(BUCKET).remove([path])
    await step('The test account’s own look is back', async () => {
      const { error } = await client.from('profiles').update(before.data).eq('user_id', id)
      if (error) throw error
      return JSON.stringify((await profile()).data) === JSON.stringify(before.data)
    })
    const made = await checkData(desktop, report)
    if (made) {
      try {
        await checkFeatures(desktop, made, report)
        await checkIntruder(other, made, report)
      } finally {
        await removeData(desktop, made, report)
      }
    }
    for (const session of [desktop, other]) await session.client.auth.signOut({ scope: 'local' })
  }
}
