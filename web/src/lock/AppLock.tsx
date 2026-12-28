import type { SupabaseClient } from '@supabase/supabase-js'
import { LockKeyhole } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useAuth } from '../auth/context'
import { Wordmark } from '../components/Logo'
import { Failure } from '../components/ui'
import { useAction } from '../lib/useAction'
import { isNative } from '../native'
import { hidePreview, isAsking, lastProof, proveOwner } from './phone'
import { readLock } from './settings'

/** Covers everything until the owner of the phone has shown who they are. Outside the Android app it does nothing. */
export function AppLock({ children }: { children: ReactNode }) {
  const auth = useAuth()
  const userId = auth.status === 'signedIn' ? auth.user.id : ''
  /** Who has got in since the app was started. A person who has just typed their password is in as well. */
  const [open, setOpen] = useState('')
  const [covered, setCovered] = useState(false)
  const [wasOut, setWasOut] = useState(false)
  if (auth.status === 'signedOut' && !wasOut) {
    setWasOut(true)
    setCovered(false)
  }
  if (userId && wasOut) {
    setWasOut(false)
    setOpen(userId)
  }
  // Turning the lock on later must not shut out the person who is using the app.
  if (userId && open !== userId && !readLock(userId).on) setOpen(userId)
  const locks = isNative() && userId !== '' && readLock(userId).on
  const first = locks && open !== userId && !wasOut

  useEffect(() => {
    if (!isNative() || !userId) return
    void hidePreview(readLock(userId).on)
    let left = 0
    let stop: (() => void) | undefined
    let gone = false
    void import('@capacitor/app').then(async ({ App }) => {
      const handle = await App.addListener('appStateChange', ({ isActive }) => {
        if (!isActive) {
          left = Date.now()
          return
        }
        if (isAsking() || !left) return
        const away = Date.now() - left
        const proved = lastProof() >= left
        left = 0
        const { on, minutes } = readLock(userId)
        // A clock that was turned back counts as a long time.
        if (on && !proved && (away < 0 || away >= minutes * 60_000)) setCovered(true)
      })
      if (gone) void handle.remove()
      else stop = () => void handle.remove()
    })
    return () => {
      gone = true
      stop?.()
    }
  }, [userId])

  const unlocked = useCallback(() => {
    setOpen(userId)
    setCovered(false)
  }, [userId])
  if (auth.status !== 'signedIn') return children
  return (
    <>
      {/* At the start nothing is drawn or loaded behind the lock. Later the page stays, so nothing typed is lost. */}
      {!first && children}
      {(first || (locks && covered)) && <LockScreen client={auth.client} onOpen={unlocked} />}
    </>
  )
}

function LockScreen({ client, onOpen }: { client: SupabaseClient; onOpen: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const asked = useRef(false)
  const { busy, failure, run } = useAction()
  const unlock = () =>
    run(async () => {
      await proveOwner('Unlock LIFEORA')
      onOpen()
    })
  const ask = useRef(unlock)
  useEffect(() => {
    // Above any dialog that was open.
    if (!dialog.current?.open) dialog.current?.showModal()
    if (asked.current) return
    asked.current = true
    void ask.current()
  }, [])
  return (
    <dialog className="lock" ref={dialog} aria-label="LIFEORA is locked" data-lock onCancel={(event) => event.preventDefault()} onClose={() => dialog.current?.showModal()}>
      <LockKeyhole aria-hidden="true" />
      <Wordmark />
      <h1>LIFEORA is locked</h1>
      <p className="muted">Use your fingerprint, or the PIN, pattern or password of this phone.</p>
      <Failure>{failure}</Failure>
      <button className="button primary" type="button" disabled={busy} onClick={unlock}>
        Unlock
      </button>
      <button className="button" type="button" disabled={busy} onClick={() => run(async () => void (await client.auth.signOut({ scope: 'local' })))}>
        Sign out instead
      </button>
    </dialog>
  )
}
