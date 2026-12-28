export const MIN_PASSWORD = 10

const MESSAGES: Record<string, string> = {
  invalid_credentials: 'The email or password is incorrect.',
  email_not_confirmed: 'Confirm your email first, using the code we sent you.',
  otp_expired: 'This code is wrong, has expired or was already used. Use the newest email, or send a new code.',
  weak_password: 'This password is too easy to guess. Use a longer or less common one.',
  same_password: 'Choose a password that is different from your current one.',
  user_already_exists: 'This account could not be created. Try signing in instead.',
  email_exists: 'This account could not be created. Try signing in instead.',
  email_address_invalid: 'Enter a valid email address.',
  signup_disabled: 'New accounts are closed at the moment.',
  over_email_send_rate_limit: 'Too many emails were requested. Wait a few minutes and try again.',
  over_request_rate_limit: 'Too many attempts. Wait a few minutes and try again.',
  reauthentication_needed: 'For your security, sign out, sign in again, and then change your password.',
  session_expired: 'Your session has ended. Sign in again.',
}

/** Plain wording for known errors, without passing on technical details. */
export function authMessage(error: { code?: string; name?: string; message?: string; status?: number }): string {
  // The library gives a server that answered with an error the same name as no connection. Only the status tells them apart.
  if (/^error sending .*email/i.test(error.message ?? '')) return 'The email could not be sent. This is a problem with LIFEORA, not with your connection. Try again later.'
  if (error.name === 'AuthRetryableFetchError' && (error.status ?? 0) >= 500) return 'The server had a problem. Try again in a moment.'
  if (error.name === 'AuthRetryableFetchError') return 'LIFEORA could not reach the server. Check your connection and try again.'
  return MESSAGES[error.code ?? ''] ?? 'Something went wrong. Try again in a moment.'
}

export const emailError = (email: string) => (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? undefined : 'Enter a valid email address.')
/** People copy codes with spaces. */
export const plainCode = (code: string) => code.replace(/\s/g, '')
export const codeError = (code: string) => (/^\d{6,10}$/.test(plainCode(code)) ? undefined : 'Enter the numbers from the email.')
export const passwordError = (password: string) => (password.length >= MIN_PASSWORD ? undefined : `Use at least ${MIN_PASSWORD} characters.`)
