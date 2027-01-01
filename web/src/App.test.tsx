import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { matchRoutes } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { expect, it } from 'vitest'
import { MODULES } from './modules'
import { routes } from './routes'
import { readyRouter } from './test/router'

const open = async (path = '/') => render(<RouterProvider router={await readyRouter(path)} />)
const mainNav = () => within(screen.getByRole('navigation', { name: 'Main' }))

it('says so when this copy has no accounts, on the dashboard and in every module', async () => {
  for (const path of ['/', ...MODULES.map((module) => `/${module.id}`)]) {
    const view = await open(path)
    expect(await screen.findByRole('heading', { level: 1, name: 'Accounts are not available' })).toBeVisible()
    view.unmount()
  }
})

it('has every module in the sidebar', async () => {
  await open()
  for (const module of MODULES) expect(mainNav().getByRole('link', { name: module.label })).toHaveAttribute('href', `/${module.id}`)
})

it('no longer has the classic app, and leaves what it saved in a browser alone', async () => {
  const saved = JSON.stringify({ tasks: [{ title: 'Old chore' }] })
  localStorage.setItem('lifeos-data-v1', saved)
  const view = await open('/settings')
  expect(document.body).not.toHaveTextContent(/classic (app|entries)|old chore/i)
  expect(localStorage.getItem('lifeos-data-v1')).toBe(saved)
  view.unmount()
  await open('/study/classic')
  expect(screen.getByRole('heading', { name: 'Page not found' })).toBeVisible()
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
  await userEvent.click(within(menu).getByRole('link', { name: 'Settings' }))
  await waitFor(() => expect(menu.open).toBe(false))
  expect(await screen.findByRole('heading', { level: 1, name: 'Settings' })).toBeVisible()
})

it('no longer has Research or Habits', async () => {
  await open()
  expect(MODULES.map((module) => module.id)).toEqual(['study', 'money', 'fitness', 'tasks', 'food'])
  expect(document.body).not.toHaveTextContent(/research|habit/i)
})

it.each(['/research', '/habits'])('shows a way back from the removed address %s', async (path) => {
  await open(path)
  expect(screen.getByRole('heading', { name: 'Page not found' })).toBeVisible()
  await userEvent.click(screen.getByRole('link', { name: 'Go to dashboard' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Accounts are not available' })).toBeVisible()
})

it('has a page behind every link', async () => {
  for (const path of ['/', '/settings', ...MODULES.map((module) => `/${module.id}`)]) {
    const view = await open(path)
    const links = [...document.querySelectorAll('a[href^="/"]')].map((link) => link.getAttribute('href') ?? '')
    expect(links.length).toBeGreaterThan(5)
    for (const href of links) expect(matchRoutes(routes, href)?.at(-1)?.route.path, `${href} on ${path}`).not.toBe('*')
    view.unmount()
  }
})

it('handles an unknown address', async () => {
  await open('/nowhere')
  expect(screen.getByRole('heading', { name: 'Page not found' })).toBeVisible()
})

it('carries the LIFEORA name in the navigation, the tab title and the settings', async () => {
  await open('/settings')
  expect(within(screen.getByRole('link', { name: 'LIFEORA home' })).getByRole('img', { name: 'LIFEORA' })).toBeVisible()
  expect(document.title).toBe('Settings · LIFEORA')
  expect(screen.getByText('Your Life. Your System.')).toBeVisible()
})
