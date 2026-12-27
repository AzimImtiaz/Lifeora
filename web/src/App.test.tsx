import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { matchRoutes } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { expect, it, vi } from 'vitest'
import { CLASSIC_KEY } from './data/classic'
import { addDays, dateKey } from './lib/format'
import { MODULES } from './modules'
import { routes } from './routes'
import { readyRouter } from './test/router'

const today = dateKey(new Date())
const sample = {
  entries: [{ date: today, studyHours: 2, subject: 'Circuits', habits: [0, 3], gymDone: true, workoutType: 'Push' }],
  transactions: [
    { date: today, type: 'Expense', category: 'Food', amount: 120, note: 'Lunch' },
    { date: today, type: 'Income', category: 'Tuition', amount: 5000 },
  ],
  tasks: [{ title: 'Late report', due: addDays(today, -1), priority: 'High' }, { title: 'Finished', done: true }],
  monthlyBudget: 100,
}
const save = (value: unknown) => localStorage.setItem(CLASSIC_KEY, JSON.stringify(value))
const open = async (path = '/') => render(<RouterProvider router={await readyRouter(path)} />)
const mainNav = () => within(screen.getByRole('navigation', { name: 'Main' }))

it('shows an empty dashboard without inventing data', async () => {
  await open()
  expect(screen.getByRole('heading', { name: 'Nothing recorded yet' })).toBeVisible()
  expect(screen.queryByRole('meter')).not.toBeInTheDocument()
})

it('shows saved data on the dashboard', async () => {
  save(sample)
  await open()
  const card = (name: string | RegExp) => within(screen.getByRole('region', { name }))
  expect(card('Today').getByRole('meter', { name: 'Study' })).toHaveAttribute('aria-valuenow', '50')
  expect(card('Upcoming tasks').getByText('Late report')).toBeVisible()
  expect(card('Upcoming tasks').getByText(/Overdue/)).toBeVisible()
  expect(card('Upcoming tasks').queryByText('Finished')).not.toBeInTheDocument()
  expect(card(/^Money in/).getByText('৳4,880')).toBeVisible()
  expect(card(/^Money in/).getByText('Over by ৳20')).toBeVisible()
  expect(card('Recent activity').getByText('Circuits')).toBeVisible()
})

it('updates when the classic app saves in another tab', async () => {
  await open()
  save(sample)
  act(() => void window.dispatchEvent(new StorageEvent('storage')))
  expect(screen.getByText('Late report')).toBeVisible()
})

it('explains unreadable data instead of crashing', async () => {
  localStorage.setItem(CLASSIC_KEY, '{broken')
  await open()
  expect(screen.getByRole('heading', { name: 'Saved data could not be read' })).toBeVisible()
})

it('opens every module from the sidebar', async () => {
  save(sample)
  await open()
  for (const module of MODULES) {
    await userEvent.click(mainNav().getByRole('link', { name: module.label }))
    expect(await screen.findByRole('heading', { level: 1, name: module.label })).toBeVisible()
    expect(mainNav().getByRole('link', { name: module.label })).toHaveAttribute('aria-current', 'page')
  }
})

it('pages through long histories', async () => {
  save({ entries: Array.from({ length: 25 }, (_, i) => ({ date: addDays(today, -i), subject: `Topic ${i}`, studyHours: 1 })) })
  await open('/study')
  expect(screen.getAllByRole('listitem')).toHaveLength(20)
  await userEvent.click(screen.getByRole('button', { name: 'Show more' }))
  expect(screen.getAllByRole('listitem')).toHaveLength(25)
  expect(screen.queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument()
})

it('starts dark, and remembers a chosen theme', async () => {
  await open('/settings')
  expect(document.documentElement.dataset.theme).toBe('dark')
  await userEvent.click(screen.getByRole('radio', { name: 'Light' }))
  expect(document.documentElement.dataset.theme).toBe('light')
  expect(localStorage.getItem('syntra-theme')).toBe('light')
})

it('collapses the sidebar and remembers it', async () => {
  const view = await open()
  await userEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }))
  view.unmount()
  await open()
  expect(screen.getByRole('button', { name: 'Expand sidebar' })).toBeVisible()
})

it('closes the phone menu after choosing a page', async () => {
  await open()
  await userEvent.click(screen.getByRole('button', { name: 'More' }))
  const menu = screen.getByRole<HTMLDialogElement>('dialog', { name: 'Menu' })
  expect(menu.open).toBe(true)
  await userEvent.click(within(menu).getByRole('link', { name: 'Food' }))
  await waitFor(() => expect(menu.open).toBe(false))
  expect(screen.getByRole('heading', { level: 1, name: 'Food' })).toBeVisible()
})

it('downloads exactly what is saved', async () => {
  save(sample)
  let blob: Blob | undefined
  URL.createObjectURL = (value) => {
    blob = value as Blob
    return 'blob:test'
  }
  URL.revokeObjectURL = () => {}
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  await open('/settings')
  await userEvent.click(screen.getByRole('button', { name: 'Download backup' }))
  expect(click).toHaveBeenCalledOnce()
  expect(JSON.parse((await blob?.text()) ?? '')).toEqual(sample)
})

it('offers no backup when there is nothing saved', async () => {
  await open('/settings')
  expect(screen.getByRole('button', { name: 'Download backup' })).toBeDisabled()
})

it('no longer has Research or Habits, and leaves their saved classic data alone', async () => {
  const entry = { date: today, habits: [0, 3], researchTitle: 'Old paper', researchMinutes: 40 }
  save({ entries: [entry] })
  await open()
  expect(MODULES.map((module) => module.id)).toEqual(['study', 'money', 'fitness', 'tasks', 'food'])
  expect(document.body).not.toHaveTextContent(/research|habit|old paper/i)
  expect(JSON.parse(localStorage.getItem(CLASSIC_KEY) ?? '')).toEqual({ entries: [entry] })
})

it.each(['/research', '/habits'])('shows a way back from the removed address %s', async (path) => {
  await open(path)
  expect(screen.getByRole('heading', { name: 'Page not found' })).toBeVisible()
  await userEvent.click(screen.getByRole('link', { name: 'Go to dashboard' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible()
})

it('has a page behind every link', async () => {
  save(sample)
  for (const path of ['/', '/settings', ...MODULES.map((module) => `/${module.id}`)]) {
    const view = await open(path)
    const links = [...document.querySelectorAll('a[href^="/"]')].map((link) => link.getAttribute('href') ?? '').filter((href) => !href.startsWith('/classic/'))
    expect(links.length).toBeGreaterThan(5)
    for (const href of links) expect(matchRoutes(routes, href)?.at(-1)?.route.path, `${href} on ${path}`).not.toBe('*')
    view.unmount()
  }
})

it('handles an unknown address', async () => {
  await open('/nowhere')
  expect(screen.getByRole('heading', { name: 'Page not found' })).toBeVisible()
})

it('is not crowded out by future-dated entries in recent activity', async () => {
  const t = (note: string, days: number) => ({ date: addDays(today, days), type: 'Expense', category: 'x', amount: 1, note })
  save({ transactions: [t('Todays lunch', 0), ...Array.from({ length: 8 }, (_, i) => t(`Planned ${i}`, i + 1))] })
  await open()
  const activity = within(screen.getByRole('region', { name: 'Recent activity' }))
  expect(activity.getByText('Todays lunch')).toBeVisible()
  expect(activity.queryByText(/Planned/)).not.toBeInTheDocument()
})

it('moves on to the new day when left open overnight', async () => {
  vi.useFakeTimers({ now: new Date(2026, 11, 27, 23, 59, 30) })
  try {
    await open()
    expect(screen.getByText('Sunday, 27 December 2026')).toBeVisible()
    act(() => void vi.advanceTimersByTime(60_000))
    expect(screen.getByText('Monday, 28 December 2026')).toBeVisible()
  } finally {
    vi.useRealTimers()
  }
})

it('reuses one classic app tab', async () => {
  await open()
  const links = screen.getAllByRole('link', { name: /classic app/i })
  expect(links.length).toBeGreaterThan(1)
  for (const link of links) expect(link).toHaveAttribute('target', 'syntra-classic')
})

it('carries the LIFEORA name in the navigation, the tab title and the settings', async () => {
  await open('/settings')
  expect(within(screen.getByRole('link', { name: 'LIFEORA home' })).getByRole('img', { name: 'LIFEORA' })).toBeVisible()
  expect(document.title).toBe('Settings · LIFEORA')
  expect(screen.getByText('Your Life. Your System.')).toBeVisible()
})
