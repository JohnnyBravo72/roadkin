import type { ReactNode } from 'react'
import { Navigate } from 'react-router'
import type { NavDirectionState } from '../../app/navDirection'
import { paths } from '../../app/paths'
import { useAuth } from './authContext'
import { isGuest } from './guest'

/**
 * The landing rule, on the start screen (Home): someone who is neither signed in nor a guest
 * yet sees Sign in first. Other addresses open directly, so shared links keep working.
 */
export function StartGate({ children }: { children: ReactNode }) {
  const { status } = useAuth()
  // The saved session is read in a moment; show nothing rather than flash the wrong screen.
  if (status === 'loading') return null
  if (status === 'signedOut' && !isGuest()) {
    return (
      <Navigate
        to={paths.signIn}
        replace
        state={{ navDirection: 'none' } satisfies NavDirectionState}
      />
    )
  }
  return children
}
