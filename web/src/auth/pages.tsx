import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { Field, Form } from '../components/form'
import { APP_LINK, isNative } from '../native'
import { useAuth } from './context'
import { Panel } from './guards'
import { authMessage, codeError, emailError, passwordError, plainCode } from './messages'

/** Where the links in emails lead: to this website, or back into the Android app. */
const pageUrl = (path: string) => (isNative() ? `${APP_LINK}${path}` : new URL(`${import.meta.env.BASE_URL}${path}`, window.location.origin).href)

function useClient() {
  const auth = useAuth()
  if (auth.status === 'unavailable') throw new Error('Accounts are not set up')
  return auth.client
}

/** The address typed on the page before. */
function useTypedEmail() {
  const email: unknown = useLocation().state?.email
  return typeof email === 'string' ? email : ''
}

/** Asks for the code from an email. The right one signs in, which moves the page on. A code works on any device, unlike a link. */
function CodeForm({ type, submitLabel }: { type: 'email' | 'recovery'; submitLabel: string }) {
  const client = useClient()
  const typed = useTypedEmail()
  return (
    <Form
      submitLabel={submitLabel}
      validate={(v) => ({ email: emailError(v.email ?? ''), code: codeError(v.code ?? '') })}
      onSubmit={async ({ email = '', code = '' }) => {
        const { error } = await client.auth.verifyOtp({ email, token: plainCode(code), type })
        return error ? authMessage(error) : undefined
      }}
    >
      {(errors) => (
        <>
          <Field label="Email" name="email" type="email" autoComplete="username" defaultValue={typed} error={errors.email} />
          <Field label="Code from the email" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={20} hint="Look in Spam too. The code works for one hour." error={errors.code} />
        </>
      )}
    </Form>
  )
}

/** Email links come back with either an error or a one-time code in the address. */
function useLinkNotice() {
  const { search, hash } = useLocation()
  const [notice] = useState(() => {
    const has = (name: string) => new URLSearchParams(search).has(name) || new URLSearchParams(hash.slice(1)).has(name)
    if (has('error') || has('error_code')) return 'This link has expired or was already used. Sign in. If your email still has to be confirmed, you can get a code there.'
    if (has('code')) return 'Your email is confirmed. Sign in to continue.'
    return undefined
  })
  return notice
}

export function LogIn() {
  const client = useClient()
  const notice = useLinkNotice()
  const navigate = useNavigate()
  return (
    <Panel title="Sign in" summary="Welcome back to LIFEORA.">
      {notice && <p className="notice">{notice}</p>}
      <Form
        submitLabel="Sign in"
        validate={(v) => ({ email: emailError(v.email ?? ''), password: v.password ? undefined : 'Enter your password.' })}
        onSubmit={async ({ email = '', password = '' }) => {
          const { error } = await client.auth.signInWithPassword({ email, password })
          // Only the right password leads here, so it tells nobody whether an account exists.
          if (error?.code === 'email_not_confirmed') return void (await navigate('/confirm-email', { state: { email } }))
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
  const navigate = useNavigate()
  return (
    <Panel title="Create your account" summary="One private place for your study, money, tasks, tuition and anything else you follow.">
      <Form
        submitLabel="Create account"
        validate={(v) => ({ email: emailError(v.email ?? ''), password: passwordError(v.password ?? '') })}
        onSubmit={async ({ name = '', email = '', password = '' }) => {
          const { data, error } = await client.auth.signUp({ email, password, options: { data: { display_name: name.trim() }, emailRedirectTo: pageUrl('login') } })
          if (error) return authMessage(error)
          if (!data.session) await navigate('/confirm-email', { state: { email } })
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
      <p className="muted">
        The <Link to="/privacy">privacy policy</Link> explains what LIFEORA stores.
      </p>
    </Panel>
  )
}

export function ConfirmEmail() {
  const client = useClient()
  const typed = useTypedEmail()
  const [again, setAgain] = useState<{ text: string; failed?: boolean }>()
  const [busy, setBusy] = useState(false)
  const resend = async () => {
    setBusy(true)
    const { error } = await client.auth.resend({ type: 'signup', email: typed, options: { emailRedirectTo: pageUrl('login') } })
    setAgain(error ? { text: authMessage(error), failed: true } : { text: 'If a code is still needed, a new one is on its way. Only the newest code works.' })
    setBusy(false)
  }
  return (
    // The same words whether or not the address already has an account, so this page cannot be used to find out.
    <Panel title="Check your email" summary={typed ? `If ${typed} can be used for a new account, a code is on its way. Enter it here.` : 'Enter the code from the email to finish creating your account.'}>
      <CodeForm type="email" submitLabel="Confirm email" />
      {typed && (
        <button className="button" type="button" disabled={busy} onClick={() => void resend()}>
          Send a new code
        </button>
      )}
      {again && (
        <p className={again.failed ? 'error' : 'muted'} role={again.failed ? 'alert' : 'status'}>
          {again.text}
        </p>
      )}
      <p className="muted">
        No email? An address that already has an account gets none. <Link to="/login">Sign in</Link> or <Link to="/forgot-password">reset your password</Link> instead.
      </p>
    </Panel>
  )
}

export function ForgotPassword() {
  const client = useClient()
  const navigate = useNavigate()
  return (
    <Panel title="Reset your password" summary="We will email you a code to choose a new one.">
      <Form
        submitLabel="Send code"
        validate={(v) => ({ email: emailError(v.email ?? '') })}
        onSubmit={async ({ email = '' }) => {
          const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: pageUrl('reset-password') })
          if (error) return authMessage(error)
          await navigate('/reset-password', { state: { email } })
        }}
      >
        {(errors) => <Field label="Email" name="email" type="email" autoComplete="username" error={errors.email} />}
      </Form>
      <p>
        <Link to="/reset-password">I already have a code</Link>
      </p>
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
  const { search, hash } = useLocation()
  const typed = useTypedEmail()
  if (auth.status !== 'signedIn' && !/[?&#](code|error|error_code)=/.test(search + hash)) {
    return (
      <Panel title="Check your email" summary={typed ? `If ${typed} has an account, a code is on its way. Enter it here.` : 'Enter the code from the email to choose a new password.'}>
        <CodeForm type="recovery" submitLabel="Continue" />
        <p>
          <Link to="/forgot-password">Send a new code</Link>
        </p>
      </Panel>
    )
  }
  if (auth.status !== 'signedIn') {
    return (
      <Panel title="This link cannot be used" summary="It may have expired, been used already, or been opened in a different browser from the one that asked for it.">
        <Link className="button primary" to="/forgot-password">
          Get a code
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
