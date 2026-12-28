import type { SupabaseClient, SupabaseClientOptions, User } from '@supabase/supabase-js'
import { steadyFetch } from '../lib/steadyFetch'
import { readStorage } from '../lib/storage'
import type { SupabaseConfig } from '../lib/supabaseConfig'

/** The library is loaded only when accounts are set up. */
export async function createAuthClient({ url, key }: SupabaseConfig, options?: SupabaseClientOptions<'public'>): Promise<SupabaseClient> {
  const { createClient } = await import('@supabase/supabase-js')
  return createClient(url, key, { ...options, global: { fetch: steadyFetch(), ...options?.global }, auth: { flowType: 'pkce', ...options?.auth } })
}

/**
 * Who is signed in on this device, read without asking the server.
 * It only decides which page to draw first. Every entry still comes from the server, which checks the sign-in itself.
 */
export function rememberedUser(client: SupabaseClient): User | null {
  try {
    const session = JSON.parse(readStorage((client as unknown as { storageKey: string }).storageKey) ?? 'null') as { refresh_token?: unknown; user?: User } | null
    return session?.refresh_token && session.user?.id ? session.user : null
  } catch {
    return null
  }
}
