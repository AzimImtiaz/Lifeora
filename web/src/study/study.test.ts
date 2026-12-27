import { describe, expect, it } from 'vitest'
import { countdown } from './Exams'
import { repeatDays } from './forms'
import { progressOf, streaks } from './shared'
import { clock, pauseTimer, readTimer, resumeTimer, startTimer, switchPhase } from './timer'

const START = Date.parse('2026-12-27T09:00:00Z')
const after = (minutes: number) => START + minutes * 60_000

describe('timer', () => {
  it('counts focus and breaks apart, and pauses as neither', () => {
    let timer = startTimer(START, { mode: 'stopwatch', focus_minutes: 25, break_minutes: 5 })
    timer = pauseTimer(timer, after(10))
    expect(readTimer(timer, after(40)).focus).toBe(600)
    timer = switchPhase(resumeTimer(timer, after(40)), after(50))
    timer = switchPhase(timer, after(55))
    expect(readTimer(timer, after(60))).toMatchObject({ focus: 1500, rest: 300, elapsed: 300, ended: false })
  })

  it('stops a Pomodoro phase at its length, so time away is never counted', () => {
    const timer = startTimer(START, { mode: 'pomodoro', focus_minutes: 25, break_minutes: 5 })
    expect(readTimer(timer, after(24))).toMatchObject({ remaining: 60, ended: false })
    expect(readTimer(timer, after(600))).toMatchObject({ remaining: 0, ended: true, focus: 1500 })
    const onBreak = switchPhase(timer, after(600))
    expect(readTimer(onBreak, after(900))).toMatchObject({ focus: 1500, rest: 300, ended: true })
  })

  it('never runs backwards when a clock is wrong', () => {
    expect(readTimer(startTimer(START, { mode: 'stopwatch', focus_minutes: 25, break_minutes: 5 }), after(-5)).focus).toBe(0)
  })

  it('shows hours only when needed', () => {
    expect([clock(0), clock(65), clock(3661)]).toEqual(['00:00', '01:05', '1:01:01'])
  })
})

describe('repeating plans', () => {
  it('falls on the chosen weekdays, across a month end and a leap day', () => {
    expect(repeatDays('2028-02-27', 'daily', [], '2028-03-01')).toEqual(['2028-02-27', '2028-02-28', '2028-02-29', '2028-03-01'])
    expect(repeatDays('2026-12-27', 'weekly', [0, 3], '2027-01-04')).toEqual(['2026-12-27', '2026-12-30', '2027-01-03'])
    expect(repeatDays('2026-12-27', 'none', [], '')).toEqual(['2026-12-27'])
  })
})

describe('progress', () => {
  it('adds topics up across chapters and handles none', () => {
    expect(progressOf([{ units: 3, units_done: 1 }, { units: 1, units_done: 1 }])).toEqual({ units: 4, done: 2, percent: 50 })
    expect(progressOf([]).percent).toBe(0)
  })

  it('keeps a streak alive until the day is over', () => {
    const days = ['1', '2', '3', '4', '5', '6']
    expect(streaks(days, new Set(['1', '2', '3', '5']))).toEqual({ current: 1, longest: 3 })
    expect(streaks(days, new Set(['5', '6']))).toEqual({ current: 2, longest: 2 })
    expect(streaks(days, new Set(['1', '4']))).toEqual({ current: 0, longest: 1 })
  })

  it('counts down in calendar days', () => {
    const now = new Date(2026, 11, 27, 22).getTime()
    const at = (day: number, hour: number) => countdown(new Date(2026, 11, day, hour).toISOString(), '2026-12-27', now)
    expect([at(27, 23), at(28, 8), at(39, 8), at(27, 9), at(26, 9), at(20, 9)]).toEqual(['Today at 23:00', 'Tomorrow', 'In 12 days', 'Earlier today', 'Yesterday', '7 days ago'])
  })
})
