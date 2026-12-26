import type { SupabaseClient, SupabaseClientOptions } from '@supabase/supabase-js'
import type { SupabaseConfig } from '../lib/supabaseConfig'

/** The library is loaded only when accounts are set up. */
export async function createAuthClient({ url, key }: SupabaseConfig, options?: SupabaseClientOptions<'public'>): Promise<SupabaseClient> {
  const { createClient } = await import('@supabase/supabase-js')
  return createClient(url, key, { ...options, auth: { flowType: 'pkce', ...options?.auth } })
}
