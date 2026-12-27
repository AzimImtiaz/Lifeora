import { useCallback, useEffect, useState } from 'react'

/** An error whose message is written for the person using the app. */
export class UserError extends Error {}

export const userMessage = (error: unknown) => (error instanceof UserError ? error.message : 'Something went wrong. Try again in a moment.')

export interface Remote<T> {
  data?: T
  /** With data, the last refresh failed and the data may be old. */
  error?: string
  /** A newer answer is on its way, so something missing may still appear. */
  pending?: boolean
  /** Loads again, keeping the current data on screen meanwhile. */
  reload: () => void
}

/** Runs `load` when it changes. Wrap it in useCallback; answers that arrive late are ignored. */
export function useRemote<T>(load: () => Promise<T>): Remote<T> {
  const [version, setVersion] = useState(0)
  const [result, setResult] = useState<{ load: () => Promise<T>; version: number; data?: T; error?: string }>()
  useEffect(() => {
    let current = true
    load().then(
      (data) => current && setResult({ load, version, data }),
      // A failed refresh keeps what is on screen, so an open form is not lost.
      (error: unknown) => current && setResult((last) => ({ load, version, data: last?.load === load ? last.data : undefined, error: userMessage(error) })),
    )
    return () => {
      current = false
    }
  }, [load, version])
  const reload = useCallback(() => setVersion((v) => v + 1), [])
  return result?.load === load ? { data: result.data, error: result.error, pending: result.version !== version, reload } : { pending: true, reload }
}

/** Runs a save and turns a failure into the message a form shows. */
export const attempt = async (work: () => Promise<void>) => work().then(() => undefined, userMessage)
