import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useAuth } from '../auth/context'
import { UserError } from '../lib/useRemote'
import { Backdrop } from './Backdrop'
import { AppearanceContext, type Draft } from './context'
import { lookOf, type Look } from './engine'
import { chooseIcon, iconOf } from './icon'
import { DEFAULTS, type Preferences, type SavedTheme } from './preferences'
import { createAppearanceApi, isSavedKey, readSaved, writeSaved, type Saved } from './store'

const LIGHT_QUERY = '(prefers-color-scheme: light)'
function watchSystem(onChange: () => void) {
  const media = matchMedia(LIGHT_QUERY)
  media.addEventListener('change', onChange)
  return () => media.removeEventListener('change', onChange)
}

function show({ scheme, vars }: Look) {
  const { dataset, style } = document.documentElement
  dataset.theme = scheme
  for (const [name, value] of Object.entries(vars)) style.setProperty(name, value)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', vars['--bg'] ?? '')
}

export function AppearanceProvider({ children }: { children: ReactNode }) {
  const auth = useAuth()
  const client = auth.status === 'signedIn' ? auth.client : null
  const userId = auth.status === 'signedIn' ? auth.user.id : null
  const api = useMemo(() => (client && userId ? createAppearanceApi(client, userId) : null), [client, userId])
  const [saved, setSaved] = useState(readSaved)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [picture, setPicture] = useState<{ path: string; url: string }>()
  const systemIsLight = useSyncExternalStore(watchSystem, () => matchMedia(LIGHT_QUERY).matches)
  /** The newest choice, for work that finishes later. */
  const latest = useRef(saved)
  const queue = useRef<Promise<unknown>>(Promise.resolve())

  const keep = useCallback((next: Saved) => {
    latest.current = next
    writeSaved(next)
    setSaved(next)
  }, [])

  /** Saves in turn and always sends the newest choice, so quick changes cannot arrive in the wrong order. */
  const push = useCallback(() => {
    if (!api) return Promise.resolve()
    const work = queue.current
      .catch(() => undefined)
      .then(async () => {
        const sent = latest.current
        if (sent.user !== userId || !sent.pending) return
        await api.save(sent)
        if (latest.current === sent) keep({ ...sent, pending: false })
      })
    queue.current = work
    return work
  }, [api, userId, keep])

  const { prefs } = saved
  const themes = useMemo(() => (saved.user === userId ? saved.themes : []), [saved, userId])
  const save = useCallback(
    async (next: Preferences, nextThemes: SavedTheme[] = latest.current.user === userId ? latest.current.themes : []) => {
      keep({ user: userId, prefs: next, themes: nextThemes, pending: api !== null })
      try {
        await push()
      } catch {
        throw new UserError('This look is used on this device, but could not be saved to your account. It is sent again when you come back online.')
      }
    },
    [api, userId, keep, push],
  )

  const apply = useCallback(
    async ({ prefs: wanted, picture: added }: Draft) => {
      const before = latest.current.prefs.image
      let next = wanted
      if (added && api) next = { ...wanted, image: await api.addImage(added.blob) }
      if (added && next.image) setPicture({ path: next.image, url: added.url })
      setDraft(null)
      await save(next)
      // A leftover file is private and harmless, so failing to remove it is not worth a message.
      if (api && before && before !== next.image) await api.removeImage(before).catch(() => undefined)
    },
    [api, save],
  )

  // The account's own look replaces what this browser remembered, now and each time the user comes back to the tab.
  useEffect(() => {
    if (!api) return
    let current = true
    const load = async () => {
      const before = latest.current
      try {
        if (before.user === userId && before.pending) return await push()
        const found = await api.load()
        if (!current || latest.current !== before) return
        if (found) {
          const next = { user: userId, ...found, pending: false }
          if (JSON.stringify(next) !== JSON.stringify(before)) keep(next)
        } else if (before.user !== null && before.user !== userId) keep({ user: userId, prefs: DEFAULTS, themes: [], pending: false })
      } catch {
        // The remembered look stays until the account can be reached.
      }
    }
    void load()
    const refresh = () => void load()
    window.addEventListener('focus', refresh)
    window.addEventListener('online', refresh)
    return () => {
      current = false
      window.removeEventListener('focus', refresh)
      window.removeEventListener('online', refresh)
    }
  }, [api, userId, keep, push])

  // Another tab of this browser changed it.
  useEffect(() => {
    const follow = (event: StorageEvent) => {
      if (!isSavedKey(event.key)) return
      latest.current = readSaved()
      setSaved(latest.current)
    }
    window.addEventListener('storage', follow)
    return () => window.removeEventListener('storage', follow)
  }, [])

  const wanted = api && (prefs.background === 'image' || draft?.prefs.background === 'image') ? prefs.image : null
  useEffect(() => {
    if (!api || !wanted || picture?.path === wanted) return
    let current = true
    api.readImage(wanted).then(
      (url) => current && setPicture({ path: wanted, url }),
      () => undefined,
    )
    return () => {
      current = false
    }
  }, [api, wanted, picture])
  const image = wanted && picture?.path === wanted ? picture.url : undefined

  const look = useMemo(() => lookOf(prefs, systemIsLight, image !== undefined), [prefs, systemIsLight, image])
  useLayoutEffect(() => show(look), [look])
  const icon = iconOf(prefs)
  useEffect(() => void chooseIcon(icon), [icon])

  return (
    <AppearanceContext value={{ prefs, themes, save, draft, setDraft, apply, image, systemIsLight, signedIn: api !== null }}>
      <Backdrop background={look.background} image={image} />
      <Backdrop background={look.background} image={image} top />
      {children}
    </AppearanceContext>
  )
}
