import type { SupabaseClient, User } from '@supabase/supabase-js'
import { useEffect, useState, type ReactNode } from 'react'
import { forgetDrive } from '../backup/drive'
import { forgetSaved } from '../lib/saved'
import { RECONNECTED } from '../lib/useRemote'
import { offlineOf } from '../offline/offline'
import { rememberedUser } from './client'
import { AuthContext, type AuthState } from './context'

const sameUser = (state: AuthState, user: User) => state.status === 'signedIn' && state.user.id === user.id && state.user.email === user.email

/** A link from an email may sign in someone else, so its answer is awaited. */
const followsLink = () => /[?&#](code|error|access_token)=/.test(window.location.search + window.location.hash)

/** Refreshing the sign-in can take long on a slow connection, so the app opens as the person it already knows. */
function startingState(client: SupabaseClient | null): AuthState {
  if (!client) return { status: 'unavailable' }
  const user = followsLink() ? null : rememberedUser(client)
  return user ? { status: 'signedIn', client, user } : { status: 'loading', client }
}

export function AuthProvider({ client, children }: { client: SupabaseClient | null; children: ReactNode }) {
  const [state, setState] = useState<AuthState>(() => startingState(client))
  useEffect(() => {
    if (!client) return
    const { data } = client.auth.onAuthStateChange((event, session) => {
      // The server could not be reached, but it has not ended this sign-in either. The library removes one that was refused.
      const user = session?.user ?? (event === 'INITIAL_SESSION' ? rememberedUser(client) : null)
      if (!user) {
        // The permission for Google Drive belongs to this person and ends with their session.
        forgetDrive()
      }
      forgetSaved(client, user?.id)
      void offlineOf(client)?.signedIn(user?.id)
      // Token refreshes repeat the same user; keeping the state avoids needless reloads.
      setState((current) => (!user ? { status: 'signedOut', client } : sameUser(current, user) ? current : { status: 'signedIn', client, user }))
      if (event === 'TOKEN_REFRESHED') window.dispatchEvent(new Event(RECONNECTED))
    })
    return () => data.subscription.unsubscribe()
  }, [client])
  return <AuthContext value={state}>{children}</AuthContext>
}
