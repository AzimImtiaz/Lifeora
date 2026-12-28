import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { RemoteView } from '../components/RemoteView'
import { RECONNECTED, useRemote, UserError } from './useRemote'

const saved = { read: () => ({ data: 'Remembered', at: new Date(2026, 11, 27, 9, 5).getTime() }), write: vi.fn() }
function Page({ load, remembered }: { load: () => Promise<string>; remembered?: typeof saved }) {
  return <RemoteView remote={useRemote(load, remembered)}>{(text) => <p>{text}</p>}</RemoteView>
}
const failing = () => Promise.reject(new UserError('No connection.'))

it('shows what is remembered, says from when it is if the newest cannot be loaded, and replaces it later', async () => {
  const load = vi.fn<() => Promise<string>>(failing)
  render(<Page load={load} remembered={saved} />)
  expect(screen.getByText('Remembered')).toBeVisible()
  expect(await screen.findByRole('alert')).toHaveTextContent('No connection. What you see is from 27 Dec, 09:05.')
  expect(saved.write).not.toHaveBeenCalled()
  load.mockResolvedValue('Newest')
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByText('Newest')).toBeVisible()
  expect(screen.queryByRole('alert')).toBeNull()
  expect(saved.write).toHaveBeenCalledWith('Newest')
})

it.each(['online', RECONNECTED])('tries a failed page again by itself on "%s", and leaves a good one alone', async (event) => {
  const load = vi.fn<() => Promise<string>>(failing)
  render(<Page load={load} />)
  await screen.findByRole('alert')
  // Lets the page start listening, which it does after drawing.
  await act(() => Promise.resolve())
  load.mockResolvedValue('Newest')
  act(() => void window.dispatchEvent(new Event(event)))
  expect(await screen.findByText('Newest')).toBeVisible()
  // Lets the page finish what it does after drawing.
  await act(() => Promise.resolve())
  act(() => void window.dispatchEvent(new Event(event)))
  expect(load).toHaveBeenCalledTimes(2)
})

it('explains a long wait without giving up on it', () => {
  vi.useFakeTimers()
  render(<Page load={() => new Promise(() => undefined)} />)
  expect(screen.getByRole('status')).toHaveTextContent('Loading')
  act(() => void vi.advanceTimersByTime(6000))
  expect(screen.getByRole('status')).toHaveTextContent('Your connection seems slow')
  vi.useRealTimers()
})
