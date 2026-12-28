import { render, screen } from '@testing-library/react'
import { RouterProvider } from 'react-router'
import { afterEach, expect, it } from 'vitest'
import { readyRouter } from '../test/router'

afterEach(() => void delete (window as { Capacitor?: unknown }).Capacitor)

it('explains privacy and account deletion to people who are not signed in', async () => {
  const { unmount } = render(<RouterProvider router={await readyRouter('/privacy')} />)
  expect(await screen.findByRole('heading', { level: 1, name: 'Privacy policy' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'delete your account' })).toHaveAttribute('href', '/delete-account')
  unmount()
  render(<RouterProvider router={await readyRouter('/delete-account')} />)
  expect(await screen.findByRole('heading', { level: 1, name: 'Delete your LIFEORA account' })).toBeInTheDocument()
  expect(screen.getByText(/type DELETE/)).toBeInTheDocument()
})
it('links to the privacy policy from Settings, and mentions in the Android app only what it has', async () => {
  const { unmount } = render(<RouterProvider router={await readyRouter('/settings')} />)
  expect(await screen.findByRole('link', { name: /^Privacy policy/ })).toHaveAttribute('href', '/privacy')
  expect(screen.getByText(/Google Drive/)).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Classic entries' })).toBeInTheDocument()
  unmount()
  Object.assign(window, { Capacitor: { isNativePlatform: () => true } })
  render(<RouterProvider router={await readyRouter('/settings')} />)
  expect(await screen.findByRole('link', { name: /^Privacy policy/ })).toBeInTheDocument()
  expect(screen.queryByText(/Google Drive/)).toBeNull()
  expect(screen.queryByRole('heading', { name: 'Classic entries' })).toBeNull()
})
