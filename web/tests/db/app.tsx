import type { SupabaseClient } from '@supabase/supabase-js'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider } from 'react-router/dom'
import { AuthProvider } from '../../src/auth/AuthProvider'
import { createAuthClient } from '../../src/auth/client'
import { readyRouter } from '../../src/test/router'
import type { TestServer } from './server'

export const PASSWORD = 'correct horse battery'
const clients: SupabaseClient[] = []

/** Opens the whole app at an address, connected to the test server. */
export async function openApp(server: TestServer, path: string, email?: string) {
  const client = await createAuthClient(
    { url: 'https://project.supabase.test', key: 'sb_publishable_test' },
    { global: { fetch: (input, init) => server.handle(new Request(input, init)) }, auth: { autoRefreshToken: false } },
  )
  clients.push(client)
  if (email) {
    const { error } = await client.auth.signInWithPassword({ email, password: PASSWORD })
    if (error) throw error
  }
  const router = await readyRouter(path)
  const view = render(
    <AuthProvider client={client}>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
  return { ...view, router, client }
}

/** Changes the page and waits until the new one is shown, so nothing is read from the old one. */
export const visit = (router: { navigate: (path: string) => Promise<void> }, path: string) => act(() => router.navigate(path))

export async function closeApps() {
  for (const client of clients.splice(0)) await client.auth.dispose?.()
  localStorage.clear()
}

export const press = async (name: string | RegExp, container: HTMLElement = document.body) => userEvent.click(await within(container).findByRole('button', { name }))
export const dialog = (name: string | RegExp) => screen.findByRole('dialog', { name })
/** The card with this heading. */
export const card = async (name: string | RegExp) => {
  const section = (await screen.findByRole('heading', { level: 2, name })).closest('section')
  if (!section) throw new Error(`No card around ${String(name)}`)
  return section
}

/** Fills a dialog's fields by label, submits it, and waits for it to close. */
export async function submit(title: string | RegExp, values: Record<string, string>, button: string) {
  const box = await dialog(title)
  for (const [label, value] of Object.entries(values)) {
    const field = within(box).getByLabelText(label)
    if (field instanceof HTMLInputElement && field.type === 'checkbox') {
      if (field.checked !== (value === 'yes')) await userEvent.click(field)
    } else if (field instanceof HTMLFieldSetElement) await userEvent.click(within(field).getByRole('radio', { name: value }))
    else if (field instanceof HTMLSelectElement) await userEvent.selectOptions(field, value)
    else {
      await userEvent.clear(field)
      if (value) await userEvent.type(field, value)
    }
  }
  await press(button, box)
  await waitFor(() => {
    if (box.isConnected) throw new Error(`Still open: ${box.textContent}`)
  })
}
