import { useCallback, useEffect, useState } from 'react'

/** An error whose message is written for the person using the app. */
export class UserError extends Error {}

export const userMessage = (error: unknown) => (error instanceof UserError ? error.message : 'Something went wrong. Try again in a moment.')

export interface Remote<T> {
  data?: T
  error?: string
  /** Loads again, keeping the current data on screen meanwhile. */
  reload: () => void
}

/** Runs `load` when it changes. Wrap it in useCallback; answers that arrive late are ignored. */
export function useRemote<T>(load: () => Promise<T>): Remote<T> {
  const [version, setVersion] = useState(0)
  const [result, setResult] = useState<{ load: () => Promise<T>; data?: T; error?: string }>()
  useEffect(() => {
    let current = true
    load().then(
      (data) => current && setResult({ load, data }),
      (error: unknown) => current && setResult({ load, error: userMessage(error) }),
    )
    return () => {
      current = false
    }
  }, [load, version])
  const reload = useCallback(() => setVersion((v) => v + 1), [])
  return result?.load === load ? { data: result.data, error: result.error, reload } : { reload }
}
