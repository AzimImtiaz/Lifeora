import { act, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { useToday } from './useToday'

const Page = () => <p>{useToday()}</p>

it('moves on to the new day when left open overnight', () => {
  vi.useFakeTimers({ now: new Date(2026, 11, 27, 23, 59, 30) })
  try {
    render(<Page />)
    expect(screen.getByText('2026-12-27')).toBeVisible()
    act(() => void vi.advanceTimersByTime(60_000))
    expect(screen.getByText('2026-12-28')).toBeVisible()
  } finally {
    vi.useRealTimers()
  }
})
