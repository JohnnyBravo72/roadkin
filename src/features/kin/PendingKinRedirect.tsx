import { useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router'
import type { NavDirectionState } from '../../app/navDirection'
import { paths } from '../../app/paths'
import { useAuth } from '../auth/authContext'
import { isGuest } from '../auth/guest'
import { firstKinRedirect, pendingKinCode } from './pendingKin'

/**
 * Takes a rider who opened a friend invite link to Home › Friends, where they answer it: once
 * signed in (after the intro and Sign in if needed), or once as a guest (who is asked to sign
 * in there). Only once for each code and state, so the rest of the app stays usable.
 */
export function PendingKinRedirect() {
  const { status } = useAuth()
  const { pathname } = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    const code = pendingKinCode()
    if (code === null || status === 'loading') return
    // Not signed in and not a guest: the start screen leads to the intro or Sign in first.
    if (status === 'signedOut' && !isGuest()) return
    // Sign in sends the rider Home once the session is there; go on from Home, not before.
    if (pathname === paths.signIn || pathname === paths.intro) return
    if (!firstKinRedirect(`${code}:${status}`)) return
    if (pathname !== paths.kin) {
      void navigate(paths.kin, {
        replace: true,
        state: { navDirection: 'none' } satisfies NavDirectionState,
      })
    }
  }, [status, pathname, navigate])

  return null
}
