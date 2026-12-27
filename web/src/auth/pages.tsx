import { useState, type ReactNode } from 'react'
import { Link, Navigate, Outlet, useLocation, useNavigate } from 'react-router'
import { Field, Form } from '../components/form'
import { Logo, Wordmark } from '../components/Logo'
import { PageHeader } from '../components/ui'
import { TAGLINE } from '../lib/brand'
import { useAuth } from './context'
import { authMessage, emailError, passwordError } from './messages'

const pageUrl = (path: string) => new URL(`${import.meta.env.BASE_URL}${path}`, window.location.origin).href

function Panel({ title, summary, children }: { title: string; summary: string; children?: ReactNode }) {
  return (
    <div className="auth">
      <div className="welcome">
        <Logo />
        <div>
          <Wordmark />
          <p>{TAGLINE}</p>
        </div>
      </div>
      <PageHeader title={title} summary={summary} />
      {children}
    </div>
  )
}

function useClient() {
  const auth = useAuth()
  if (auth.status === 'unavailable') throw new Error('Accounts are not set up')
  return auth.client
}

/** Wraps every account page, so none of them can appear half-working. */
export function AccountsReady() {
  const { status } = useAuth()
  if (status === 'unavailable') return <Panel title="Accounts are not available" summary="This copy of LIFEORA has no account service set up. Your entries stay on this device." />
  if (status === 'loading') return <p className="loading" role="status">Loading</p>
  return <Outlet />
}

export function RequireSignIn() {
  const { pathname, search } = useLocation()
  return useAuth().status === 'signedIn' ? <Outlet /> : <Navigate to="/login" replace state={{ from: pathname + search }} />
}

export function RequireSignedOut() {
  const from: unknown = useLocation().state?.from
  return useAuth().status === 'signedIn' ? <Navigate to={typeof from === 'string' ? from : '/account'} replace /> : <Outlet />
}

/** Email links come back with either an error or a one-time code in the address. */
function useLinkNotice() {
  const { search, hash } = useLocation()
  const [notice] = useState(() => {
    const has = (name: string) => new URLSearchParams(search).has(name) || new URLSearchParams(hash.slice(1)).has(name)
    if (has('error') || has('error_code')) return 'This link has expired or was already used. Sign in, or create the account again to get a new link.'
    if (has('code')) return 'Your email is confirmed. Sign in to continue.'
    return undefined
  })
  return notice
}

export function LogIn() {
  const client = useClient()
  const notice = useLinkNotice()
  return (
    <Panel title="Sign in" summary="Welcome back to LIFEORA.">
      {notice && <p className="notice">{notice}</p>}
      <Form
        submitLabel="Sign in"
        validate={(v) => ({ email: emailError(v.email ?? ''), password: v.password ? undefined : 'Enter your password.' })}
        onSubmit={async ({ email = '', password = '' }) => {
          const { error } = await client.auth.signInWithPassword({ email, password })
          return error ? authMessage(error) : undefined
        }}
      >
        {(errors) => (
          <>
            <Field label="Email" name="email" type="email" autoComplete="username" error={errors.email} />
            <Field label="Password" name="password" type="password" autoComplete="current-password" error={errors.password} />
          </>
        )}
      </Form>
      <p>
        <Link to="/forgot-password">Forgot your password?</Link>
      </p>
      <p>
        New to LIFEORA? <Link to="/signup">Create an account</Link>
      </p>
    </Panel>
  )
}

export function SignUp() {
  const client = useClient()
  const [sentTo, setSentTo] = useState<string>()
  // The same message whether or not the address already has an account, so this page cannot be used to find out.
  if (sentTo) return <Panel title="Check your email" summary={`If ${sentTo} can be used for a new account, a confirmation link is on its way. Open it in this browser.`} />
  return (
    <Panel title="Create your account" summary="One private place for your study, money, tasks, fitness, food and tuition.">
      <Form
        submitLabel="Create account"
        validate={(v) => ({ email: emailError(v.email ?? ''), password: passwordError(v.password ?? '') })}
        onSubmit={async ({ name = '', email = '', password = '' }) => {
          const { data, error } = await client.auth.signUp({ email, password, options: { data: { display_name: name.trim() }, emailRedirectTo: pageUrl('login') } })
          if (error) return authMessage(error)
          if (!data.session) setSentTo(email)
        }}
      >
        {(errors) => (
          <>
            <Field label="Name (optional)" name="name" autoComplete="name" maxLength={80} />
            <Field label="Email" name="email" type="email" autoComplete="username" error={errors.email} />
            <Field label="Password" name="password" type="password" autoComplete="new-password" hint="At least 10 characters." error={errors.password} />
          </>
        )}
      </Form>
      <p>
        Already have an account? <Link to="/login">Sign in</Link>
      </p>
    </Panel>
  )
}

export function ForgotPassword() {
  const client = useClient()
  const [sentTo, setSentTo] = useState<string>()
  if (sentTo) return <Panel title="Check your email" summary={`If ${sentTo} has an account, a reset link is on its way. Open it in this browser.`} />
  return (
    <Panel title="Reset your password" summary="We will email you a link to choose a new one.">
      <Form
        submitLabel="Send reset link"
        validate={(v) => ({ email: emailError(v.email ?? '') })}
        onSubmit={async ({ email = '' }) => {
          const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: pageUrl('reset-password') })
          if (error) return authMessage(error)
          setSentTo(email)
        }}
      >
        {(errors) => <Field label="Email" name="email" type="email" autoComplete="username" error={errors.email} />}
      </Form>
      <p>
        <Link to="/login">Back to sign in</Link>
      </p>
    </Panel>
  )
}

export function ResetPassword() {
  const auth = useAuth()
  const client = useClient()
  const navigate = useNavigate()
  if (auth.status !== 'signedIn') {
    return (
      <Panel title="This link cannot be used" summary="It may have expired, been used already, or been opened in a different browser from the one that asked for it.">
        <Link className="button primary" to="/forgot-password">
          Get a new link
        </Link>
      </Panel>
    )
  }
  return (
    <Panel title="Choose a new password" summary={`For ${auth.user.email ?? 'your account'}.`}>
      <Form
        submitLabel="Save password"
        validate={(v) => ({ password: passwordError(v.password ?? ''), repeat: v.repeat === v.password ? undefined : 'The passwords do not match.' })}
        onSubmit={async ({ password = '' }) => {
          const { error } = await client.auth.updateUser({ password })
          if (error) return authMessage(error)
          await navigate('/account', { replace: true, state: { saved: 'Your password was changed.' } })
        }}
      >
        {(errors) => (
          <>
            <Field label="New password" name="password" type="password" autoComplete="new-password" hint="At least 10 characters." error={errors.password} />
            <Field label="Repeat new password" name="repeat" type="password" autoComplete="new-password" error={errors.repeat} />
          </>
        )}
      </Form>
    </Panel>
  )
}
