import type { SupabaseClient, User } from '@supabase/supabase-js'
import { useEffect, useState, type ReactNode } from 'react'
import { forgetDrive } from '../backup/drive'
import { AuthContext, type AuthState } from './context'

const sameUser = (state: AuthState, user: User) => state.status === 'signedIn' && state.user.id === user.id && state.user.email === user.email

export function AuthProvider({ client, children }: { client: SupabaseClient | null; children: ReactNode }) {
  const [state, setState] = useState<AuthState>(client ? { status: 'loading', client } : { status: 'unavailable' })
  useEffect(() => {
    if (!client) return
    const { data } = client.auth.onAuthStateChange((_event, session) => {
      // The permission for Google Drive belongs to this person and ends with their session.
      if (!session) forgetDrive()
      // Token refreshes repeat the same user; keeping the state avoids needless reloads.
      setState((current) => (!session ? { status: 'signedOut', client } : sameUser(current, session.user) ? current : { status: 'signedIn', client, user: session.user }))
    })
    return () => data.subscription.unsubscribe()
  }, [client])
  return <AuthContext value={state}>{children}</AuthContext>
}
