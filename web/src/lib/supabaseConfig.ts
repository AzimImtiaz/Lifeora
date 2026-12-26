export interface SupabaseConfig {
  url: string
  key: string
}

function jwtRole(key: string): unknown {
  try {
    const payload = key.split('.')[1] ?? ''
    return JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/'))).role
  } catch {
    return undefined
  }
}

/**
 * Everything in a VITE_ variable ends up in the public website, so a secret key is refused.
 * The build runs this check too. Returns null when accounts are not set up.
 */
export function readSupabaseConfig(env: Record<string, string | undefined>): SupabaseConfig | null {
  const url = env.VITE_SUPABASE_URL?.trim()
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
  if (!url && !key) return null
  if (!url || !key) throw new Error('Set both VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY, or neither.')
  if (key.startsWith('sb_secret_') || jwtRole(key) === 'service_role') {
    throw new Error('VITE_SUPABASE_PUBLISHABLE_KEY holds a SECRET key, which would become public. Use the publishable key, and replace the secret one in Supabase if it was shared.')
  }
  const { protocol, hostname } = new URL(url)
  if (protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(hostname)) throw new Error('VITE_SUPABASE_URL must start with https://')
  return { url, key }
}
