import type { SupabaseClient } from '@supabase/supabase-js'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider } from 'react-router/dom'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createFakeSupabase } from '../test/fakeSupabase'
import { readyRouter } from '../test/router'
import { AuthProvider } from './AuthProvider'
import { createAuthClient } from './client'

const EMAIL = 'amina@example.test'
const PASSWORD = 'correct horse battery'
let server: ReturnType<typeof createFakeSupabase>
const clients: SupabaseClient[] = []

beforeEach(() => {
  server = createFakeSupabase()
  window.history.replaceState(null, '', '/')
})
afterEach(async () => {
  for (const client of clients.splice(0)) await client.auth.dispose?.()
})

/** Opens the app as if the address had just been visited in this browser. */
async function visit(path: string) {
  window.history.replaceState(null, '', path)
  const client = await createAuthClient({ url: 'https://project.supabase.test', key: 'sb_publishable_test' }, { global: { fetch: (input, init) => server.handle(new Request(input, init)) }, auth: { autoRefreshToken: false } })
  clients.push(client)
  const router = await readyRouter(path)
  const view = render(
    <AuthProvider client={client}>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
  return { ...view, router }
}
const heading = (name: string) => screen.findByRole('heading', { level: 1, name })
const fill = async (label: string | RegExp, value: string) => {
  const input = await screen.findByLabelText(label)
  await userEvent.clear(input)
  await userEvent.type(input, value)
}
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }))
async function signIn(password = PASSWORD) {
  await fill('Email', EMAIL)
  await fill('Password', password)
  await press('Sign in')
}

describe('without an account service', () => {
  it('offers no sign-in, explains why, and keeps the rest working', async () => {
    render(<RouterProvider router={await readyRouter('/login')} />)
    expect(await heading('Accounts are not available')).toBeVisible()
    expect(screen.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument()
    expect(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Study' })).toBeVisible()
  })
})

describe('signing in', () => {
  it('signs in, stays signed in after a reload, and signs out', async () => {
    server.add(EMAIL, PASSWORD, true, 'Amina')
    const first = await visit('/login')
    await signIn()
    expect(await heading('Account')).toBeVisible()
    expect(await screen.findByLabelText('Full name')).toHaveValue('Amina')
    first.unmount()
    await visit('/account')
    expect(await heading('Account')).toBeVisible()
    await press('Sign out')
    expect(await heading('Sign in')).toBeVisible()
    expect(Object.keys(localStorage).filter((key) => key.startsWith('sb-') && key.endsWith('auth-token'))).toEqual([])
  })

  it('gives the same answer for a wrong password and an unknown email', async () => {
    await visit('/login')
    await signIn()
    expect(await screen.findByRole('alert')).toHaveTextContent('The email or password is incorrect.')
    server.add(EMAIL, PASSWORD)
    await signIn('wrong password')
    expect(await screen.findByRole('alert')).toHaveTextContent('The email or password is incorrect.')
    expect(document.body).not.toHaveTextContent('internal detail')
  })

  it('checks the form before contacting the server', async () => {
    await visit('/login')
    await fill('Email', 'not-an-email')
    await press('Sign in')
    expect(screen.getByText('Enter a valid email address.')).toBeVisible()
    expect(screen.getByLabelText('Email')).toHaveFocus()
    expect(server.requests).toEqual([])
  })

  it('explains a lost connection', async () => {
    await visit('/login')
    server.state.offline = true
    await signIn()
    expect(await screen.findByRole('alert')).toHaveTextContent('could not reach the server')
  })

  it('keeps visitors out of the account page', async () => {
    await visit('/account')
    expect(await heading('Sign in')).toBeVisible()
    expect(server.requests).toEqual([])
  })
})

describe('creating an account', () => {
  it('requires a long enough password', async () => {
    await visit('/signup')
    await fill('Email', EMAIL)
    await fill('Password', 'short')
    await press('Create account')
    expect(screen.getByText('Use at least 10 characters.')).toBeVisible()
    expect(server.accounts).toEqual([])
  })

  it('asks for confirmation, and the emailed link signs in', async () => {
    const view = await visit('/signup')
    await fill('Name (optional)', 'Amina')
    await fill('Email', EMAIL)
    await fill('Password', PASSWORD)
    await press('Create account')
    expect(await heading('Check your email')).toBeVisible()
    expect(server.requests[0]?.path).toContain(encodeURIComponent(`${window.location.origin}/login`))
    view.unmount()
    const early = await visit('/login')
    await signIn()
    expect(await heading('Check your email')).toBeVisible()
    expect(screen.getByLabelText('Email')).toHaveValue(EMAIL)
    early.unmount()
    await visit('/login?code=confirm')
    expect(await heading('Account')).toBeVisible()
    expect(await screen.findByLabelText('Full name')).toHaveValue('Amina')
  })

  it('confirms with the code from the email, on any device', async () => {
    await visit('/signup')
    await fill('Email', EMAIL)
    await fill('Password', PASSWORD)
    await press('Create account')
    expect(await heading('Check your email')).toBeVisible()
    expect(screen.getByText(/already has an account gets none/)).toBeVisible()
    expect(screen.getByLabelText('Email')).toHaveValue(EMAIL)
    await fill('Code from the email', 'abc')
    await press('Confirm email')
    expect(screen.getByText('Enter the numbers from the email.')).toBeVisible()
    await fill('Code from the email', '11111111')
    await press('Confirm email')
    expect(await screen.findByRole('alert')).toHaveTextContent('This code is wrong')
    expect(server.accounts[0]?.confirmed).toBe(false)
    await press('Send a new code')
    expect(await screen.findByText(/a new one is on its way/)).toBeVisible()
    expect(server.requests.at(-1)).toMatchObject({ path: expect.stringContaining('/auth/v1/resend'), body: { type: 'signup', email: EMAIL } })
    await fill('Code from the email', '1234 5678')
    await press('Confirm email')
    expect(await heading('Account')).toBeVisible()
    expect(server.accounts[0]?.confirmed).toBe(true)
  })

  it('does not reveal that an email already has an account', async () => {
    server.add(EMAIL, 'another password')
    await visit('/signup')
    await fill('Email', EMAIL)
    await fill('Password', PASSWORD)
    await press('Create account')
    expect(await heading('Check your email')).toBeVisible()
    expect(screen.getByText(/already has an account gets none/)).toBeVisible()
    expect(server.accounts[0]?.password).toBe('another password')
  })

  it('explains an expired link', async () => {
    await visit('/login?error=access_denied&error_code=otp_expired')
    expect(await screen.findByText(/link has expired/)).toBeVisible()
  })
})

describe('resetting a password', () => {
  it('sets a new password through the emailed link', async () => {
    server.add(EMAIL, PASSWORD)
    const view = await visit('/forgot-password')
    await fill('Email', EMAIL)
    await press('Send code')
    expect(await heading('Check your email')).toBeVisible()
    view.unmount()
    await visit('/reset-password?code=recover')
    await fill('New password', PASSWORD)
    await fill('Repeat new password', 'something else')
    await press('Save password')
    expect(screen.getByText('The passwords do not match.')).toBeVisible()
    await fill('Repeat new password', PASSWORD)
    await press('Save password')
    expect(await screen.findByRole('alert')).toHaveTextContent('different from your current one')
    await fill('New password', 'a brand new password')
    await fill('Repeat new password', 'a brand new password')
    await press('Save password')
    expect(await screen.findByText('Your password was changed.')).toBeVisible()
    expect(server.accounts[0]?.password).toBe('a brand new password')
  })

  it('sets a new password with the code from the email', async () => {
    server.add(EMAIL, PASSWORD)
    await visit('/forgot-password')
    await fill('Email', EMAIL)
    await press('Send code')
    expect(await heading('Check your email')).toBeVisible()
    await fill('Code from the email', '12345678')
    await press('Continue')
    expect(await screen.findByRole('alert')).toHaveTextContent('This code is wrong')
    await fill('Code from the email', '87654321')
    await press('Continue')
    expect(await heading('Choose a new password')).toBeVisible()
    await fill('New password', 'a brand new password')
    await fill('Repeat new password', 'a brand new password')
    await press('Save password')
    expect(await screen.findByText('Your password was changed.')).toBeVisible()
    expect(server.accounts[0]?.password).toBe('a brand new password')
  })

  it('can enter a code after the app was closed', async () => {
    server.add(EMAIL, PASSWORD)
    const view = await visit('/forgot-password')
    await fill('Email', EMAIL)
    await press('Send code')
    await heading('Check your email')
    view.unmount()
    await visit('/forgot-password')
    await userEvent.click(await screen.findByRole('link', { name: 'I already have a code' }))
    await heading('Check your email')
    await fill('Email', EMAIL)
    await fill('Code from the email', '87654321')
    await press('Continue')
    expect(await heading('Choose a new password')).toBeVisible()
  })

  it('refuses a link opened in a different browser', async () => {
    server.add(EMAIL, PASSWORD)
    const view = await visit('/forgot-password')
    await fill('Email', EMAIL)
    await press('Send code')
    await heading('Check your email')
    view.unmount()
    localStorage.clear()
    await visit('/reset-password?code=recover')
    expect(await heading('This link cannot be used')).toBeVisible()
  })
})

describe('profile', () => {
  it('saves changes to the signed-in account only', async () => {
    server.add('other@example.test', PASSWORD, true, 'Other')
    server.add(EMAIL, PASSWORD)
    await visit('/login')
    await signIn()
    await fill('Full name', 'Amina')
    await userEvent.selectOptions(screen.getByLabelText('Currency'), 'USD')
    await userEvent.selectOptions(screen.getByLabelText('Time zone'), 'Asia/Dhaka')
    await userEvent.selectOptions(screen.getByLabelText('Week starts on'), 'Saturday')
    await press('Save profile')
    expect(await screen.findByText('Profile saved.')).toBeVisible()
    expect(server.accounts[1]?.profile).toEqual({ display_name: 'Amina', currency: 'USD', timezone: 'Asia/Dhaka', week_starts_on: 6 })
    expect(server.accounts[0]?.profile.display_name).toBe('Other')
  })

  it('recovers when the profile cannot be loaded or saved', async () => {
    server.add(EMAIL, PASSWORD, true, 'Amina')
    server.state.failProfiles = true
    await visit('/login')
    await signIn()
    expect(await screen.findByText('Your profile could not be loaded.')).toBeVisible()
    server.state.failProfiles = false
    await press('Try again')
    expect(await screen.findByLabelText('Full name')).toHaveValue('Amina')
    server.state.failProfiles = true
    await fill('Full name', 'Changed')
    await press('Save profile')
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be saved')
    expect(screen.getByLabelText('Full name')).toHaveValue('Changed')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save profile' })).toBeEnabled())
  })
})
