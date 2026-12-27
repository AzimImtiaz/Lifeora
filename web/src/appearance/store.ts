import type { SupabaseClient } from '@supabase/supabase-js'
import { check } from '../lib/database'
import { asDataUrl } from '../lib/picture'
import { readStorage, writeStorage } from '../lib/storage'
import { lookOf } from './engine'
import { DEFAULTS, imageFolder, parsePreferences, parseThemes, type Preferences, type SavedTheme } from './preferences'

const KEY = 'lifeora-appearance'
/** Used before themes could be personalized. Read once, and kept in step for older open tabs. */
const OLD_KEY = 'syntra-theme'
const BUCKET = 'attachments'

export interface Saved {
  /** Whose choice this is. null is a visitor of this browser. */
  user: string | null
  prefs: Preferences
  themes: SavedTheme[]
  /** Chosen here, but not stored in the account yet. */
  pending: boolean
}

export function readSaved(): Saved {
  try {
    const saved: unknown = JSON.parse(readStorage(KEY) ?? 'null')
    if (typeof saved === 'object' && saved !== null) {
      const { user, prefs, themes, pending } = saved as Record<string, unknown>
      return { user: typeof user === 'string' ? user : null, prefs: parsePreferences(prefs), themes: parseThemes(themes), pending: pending === true }
    }
  } catch {
    // A damaged copy is replaced by the next choice.
  }
  const old = readStorage(OLD_KEY)
  return { user: null, prefs: { ...DEFAULTS, theme: old === 'light' || old === 'system' ? old : 'dark' }, themes: [], pending: false }
}

/** Also keeps the finished look, which index.html applies before the first paint. The picture comes later, so its place starts plain. */
export function writeSaved(saved: Saved) {
  const { theme } = saved.prefs
  const [dark, light] = [lookOf(saved.prefs, false), lookOf(saved.prefs, true)]
  writeStorage(KEY, JSON.stringify({ ...saved, looks: theme === 'system' ? { dark, light } : { dark, light: dark } }))
  writeStorage(OLD_KEY, theme === 'system' ? 'system' : dark.scheme)
}
export const isSavedKey = (key: string | null) => key === KEY

/** All reads and writes for the look. The database and the file storage limit every one of them to the signed-in user. */
export function createAppearanceApi(client: SupabaseClient, userId: string) {
  const files = client.storage.from(BUCKET)
  return {
    /** null when nothing was chosen in this account yet. */
    load: async () => {
      const row = check(await client.from('profiles').select('appearance, saved_themes').eq('user_id', userId).single()) as { appearance?: object; saved_themes?: unknown }
      return row.appearance && Object.keys(row.appearance).length ? { prefs: parsePreferences(row.appearance), themes: parseThemes(row.saved_themes) } : null
    },
    save: async ({ prefs, themes }: Pick<Saved, 'prefs' | 'themes'>) => void check(await client.from('profiles').update({ appearance: prefs, saved_themes: themes }).eq('user_id', userId)),
    addImage: async (picture: Blob) => {
      const path = `${imageFolder(userId)}/${crypto.randomUUID()}`
      check(await files.upload(path, await picture.arrayBuffer(), { contentType: 'image/jpeg' }))
      return path
    },
    readImage: async (path: string) => asDataUrl(check<Blob>(await files.download(path))),
    removeImage: async (path: string) => void check(await files.remove([path])),
  }
}
