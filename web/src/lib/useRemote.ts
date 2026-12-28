import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Saved } from './saved'

/** An error whose message is written for the person using the app. */
export class UserError extends Error {}

export const userMessage = (error: unknown) => (error instanceof UserError ? error.message : 'Something went wrong. Try again in a moment.')

export interface Remote<T> {
  data?: T
  /** With data, the last refresh failed and the data may be old. */
  error?: string
  /** A newer answer is on its way, so something missing may still appear. */
  pending?: boolean
  /** The data was remembered from this moment; the newest has not arrived. */
  savedAt?: number
  /** Loads again, keeping the current data on screen meanwhile. */
  reload: () => void
}

/** Sent when the sign-in works again after the server could not be reached. */
export const RECONNECTED = 'lifeora-reconnected'

/**
 * Runs `load` when it changes. Wrap it in useCallback; answers that arrive late are ignored.
 * With `saved`, what was loaded before is shown until the new answer is here.
 */
export function useRemote<T>(load: () => Promise<T>, saved?: Saved<T>): Remote<T> {
  const [version, setVersion] = useState(0)
  const [result, setResult] = useState<{ load: () => Promise<T>; version: number; data?: T; error?: string; savedAt?: number }>()
  const early = useMemo(() => saved?.read(), [saved])
  useEffect(() => {
    let current = true
    load().then(
      (data) => {
        if (!current) return
        saved?.write(data)
        setResult({ load, version, data })
      },
      // A failed refresh keeps what is on screen, so an open form is not lost.
      (error: unknown) =>
        current &&
        setResult((last) => (last?.load === load ? { ...last, version, error: userMessage(error) } : { load, version, data: early?.data, savedAt: early?.at, error: userMessage(error) })),
    )
    return () => {
      current = false
    }
  }, [load, version, saved, early])
  const reload = useCallback(() => setVersion((v) => v + 1), [])
  // Entries that waited on this device have arrived.
  useEffect(() => {
    window.addEventListener('lifeora-synced', reload)
    return () => window.removeEventListener('lifeora-synced', reload)
  }, [reload])
  const failed = result?.load === load && result.error !== undefined
  // What failed for want of a connection is tried again when there is one.
  useEffect(() => {
    if (!failed) return
    window.addEventListener('online', reload)
    window.addEventListener(RECONNECTED, reload)
    return () => {
      window.removeEventListener('online', reload)
      window.removeEventListener(RECONNECTED, reload)
    }
  }, [failed, reload])
  return result?.load === load
    ? { data: result.data, error: result.error, savedAt: result.savedAt, pending: result.version !== version, reload }
    : { data: early?.data, savedAt: early?.at, pending: true, reload }
}

/** Runs a save and turns a failure into the message a form shows. */
export const attempt = async (work: () => Promise<void>) => work().then(() => undefined, userMessage)
