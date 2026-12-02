import { createContext, useContext } from 'react'
import type { AuthUser } from '../../lib/api/auth'

export interface AuthState {
  /** 'loading' only until the saved session (if any) has been read at start-up. */
  status: 'loading' | 'signedIn' | 'signedOut'
  user: AuthUser | null
}

export const AuthContext = createContext<AuthState | null>(null)

export function useAuth(): AuthState {
  const state = useContext(AuthContext)
  if (!state) throw new Error('useAuth must be used inside <AuthProvider>')
  return state
}
