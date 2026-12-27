export interface TimerState {
  mode: 'stopwatch' | 'pomodoro'
  phase: 'focus' | 'break'
  started_at: string
  /** null while paused. */
  running_since: string | null
  /** Time in this phase before running_since. */
  phase_seconds: number
  /** Totals of the phases already finished. */
  focus_seconds: number
  break_seconds: number
  focus_minutes: number
  break_minutes: number
}

const lengthOf = (timer: TimerState) => (timer.mode === 'stopwatch' ? Infinity : (timer.phase === 'focus' ? timer.focus_minutes : timer.break_minutes) * 60)

/**
 * Works from saved moments, so a reload or a sleeping computer changes nothing. A Pomodoro phase
 * stops counting at its length and waits: time away from the desk is never counted as study.
 */
export function readTimer(timer: TimerState, now: number) {
  const length = lengthOf(timer)
  const running = timer.running_since ? Math.max(0, Math.floor((now - Date.parse(timer.running_since)) / 1000)) : 0
  const elapsed = Math.min(length, timer.phase_seconds + running)
  return {
    elapsed,
    remaining: length - elapsed,
    ended: elapsed >= length,
    focus: timer.focus_seconds + (timer.phase === 'focus' ? elapsed : 0),
    rest: timer.break_seconds + (timer.phase === 'break' ? elapsed : 0),
  }
}

export const startTimer = (now: number, options: Pick<TimerState, 'mode' | 'focus_minutes' | 'break_minutes'>): TimerState => ({
  ...options,
  phase: 'focus',
  started_at: new Date(now).toISOString(),
  running_since: new Date(now).toISOString(),
  phase_seconds: 0,
  focus_seconds: 0,
  break_seconds: 0,
})

export const pauseTimer = <T extends TimerState>(timer: T, now: number): T => ({ ...timer, phase_seconds: readTimer(timer, now).elapsed, running_since: null })
export const resumeTimer = <T extends TimerState>(timer: T, now: number): T => ({ ...timer, running_since: new Date(now).toISOString() })

/** Ends this phase and starts the other one. */
export function switchPhase<T extends TimerState>(timer: T, now: number): T {
  const { focus, rest } = readTimer(timer, now)
  return { ...timer, phase: timer.phase === 'focus' ? 'break' : 'focus', running_since: new Date(now).toISOString(), phase_seconds: 0, focus_seconds: focus, break_seconds: rest }
}

export function clock(seconds: number): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  const hours = Math.floor(seconds / 3600)
  return `${hours ? `${hours}:` : ''}${pad(Math.floor(seconds / 60) % 60)}:${pad(seconds % 60)}`
}
