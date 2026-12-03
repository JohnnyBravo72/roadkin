import type { ReactNode } from 'react'
import { Navigate } from 'react-router'
import type { NavDirectionState } from '../../app/navDirection'
import { paths } from '../../app/paths'
import { hasSeenIntro } from '../onboarding/introSeen'
import { useAuth } from './authContext'
import { isGuest } from './guest'

/**
 * The landing rule, on the start screen (Home): someone who is neither signed in nor a guest
 * yet sees the intro on this device's first launch, and Sign in after that. Other addresses
 * open directly, so shared links keep working.
 */
export function StartGate({ children }: { children: ReactNode }) {
  const { status } = useAuth()
  // The saved session is read in a moment; show nothing rather than flash the wrong screen.
  if (status === 'loading') return null
  if (status === 'signedOut' && !isGuest()) {
    return (
      <Navigate
        to={hasSeenIntro() ? paths.signIn : paths.intro}
        replace
        state={{ navDirection: 'none' } satisfies NavDirectionState}
      />
    )
  }
  return children
}
