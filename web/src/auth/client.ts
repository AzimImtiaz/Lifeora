import type { Session, SupabaseClient, SupabaseClientOptions, User } from '@supabase/supabase-js'
import { steadyFetch } from '../lib/steadyFetch'
import { readStorage } from '../lib/storage'
import type { SupabaseConfig } from '../lib/supabaseConfig'
import { connectOffline, createOffline } from '../offline/offline'

/** The library is loaded only when accounts are set up. */
export async function createAuthClient({ url, key }: SupabaseConfig, options?: SupabaseClientOptions<'public'>): Promise<SupabaseClient> {
  const { createClient } = await import('@supabase/supabase-js')
  // Both need each other. Nothing is asked before the client is there.
  const parts: { client?: SupabaseClient; ask?: SupabaseClient['auth']['getSession'] } = {}
  const offline = createOffline({
    url,
    key,
    send: options?.global?.fetch ?? steadyFetch(),
    remembered: () => parts.client && rememberedUser(parts.client)?.id,
    token: async () => {
      const session = (await parts.ask?.())?.data.session
      return session ? { id: session.user.id, token: session.access_token } : undefined
    },
  })
  const client = createClient(url, key, { ...options, global: { ...options?.global, fetch: offline.fetch }, auth: { flowType: 'pkce', ...options?.auth } })
  const ask = client.auth.getSession.bind(client.auth)
  parts.client = client
  parts.ask = ask
  // A sign-in is renewed every hour by the server. While this device answers by itself, nobody has to wait for that.
  client.auth.getSession = async () => {
    const answer = await offline.unlessAway(ask)
    return answer ?? ({ data: { session: rememberedSession(client) }, error: null } as Awaited<ReturnType<typeof ask>>)
  }
  connectOffline(client, offline)
  return client
}

function rememberedSession(client: SupabaseClient): Session | null {
  try {
    const session = JSON.parse(readStorage((client as unknown as { storageKey: string }).storageKey) ?? 'null') as Session | null
    return session?.refresh_token && session.user?.id ? session : null
  } catch {
    return null
  }
}

/**
 * Who is signed in on this device, read without asking the server.
 * It only decides which page to draw first. Every entry still comes from the server, which checks the sign-in itself.
 */
export const rememberedUser = (client: SupabaseClient): User | null => rememberedSession(client)?.user ?? null
