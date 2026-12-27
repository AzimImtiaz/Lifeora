import { useEffect, useState } from 'react'

/** The current time, updated every second while something is running. */
export function useNow(running: boolean): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const update = () => setNow(Date.now())
    const first = setTimeout(update)
    const timer = running ? setInterval(update, 1000) : undefined
    return () => {
      clearTimeout(first)
      clearInterval(timer)
    }
  }, [running])
  return now
}
