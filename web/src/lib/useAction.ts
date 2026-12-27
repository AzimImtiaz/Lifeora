import { useState } from 'react'
import { userMessage } from './useRemote'

/** For a control that saves at once: blocks a second click and keeps the message when it fails. */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string>()
  const run = async (work: () => Promise<unknown>) => {
    setBusy(true)
    setFailure(undefined)
    try {
      await work()
      return true
    } catch (error) {
      setFailure(userMessage(error))
      return false
    } finally {
      setBusy(false)
    }
  }
  return { busy, failure, run }
}
