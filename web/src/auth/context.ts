import type { SupabaseClient, User } from '@supabase/supabase-js'
import { createContext, use } from 'react'

export type AuthState =
  /** Accounts are not set up in this copy of the app. */
  | { status: 'unavailable' }
  | { status: 'loading' | 'signedOut'; client: SupabaseClient }
  | { status: 'signedIn'; client: SupabaseClient; user: User }

export const AuthContext = createContext<AuthState>({ status: 'unavailable' })
export const useAuth = () => use(AuthContext)
