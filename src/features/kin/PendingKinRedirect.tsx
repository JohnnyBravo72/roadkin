import { useEffect } from 'react'
import { useLocation, useNavigate, type To } from 'react-router'
import type { NavDirectionState } from '../../app/navDirection'
import { paths } from '../../app/paths'
import { useAuth } from '../auth/authContext'
import { isGuest } from '../auth/guest'
import {
  clearPendingRiderToken,
  firstKinRedirect,
  keepKinLink,
  pendingKinCode,
  pendingRiderToken,
  resetKinRedirects,
} from './pendingKin'
import type { FoundWithState } from './riderLink'

/**
 * Takes a rider who opened a Friends link to where they answer it: an invite to Home › Friends, a
 * rider's personal link or QR to that rider. Once signed in (after the intro and Sign in if
 * needed), or once as a guest (who is asked to sign in there), so the rest of the app stays usable.
 */
export function PendingKinRedirect() {
  const { status } = useAuth()
  const { pathname, search, hash } = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    function goTo(to: To, state?: FoundWithState) {
      void navigate(to, {
        replace: true,
        state: { ...state, navDirection: 'none' } satisfies NavDirectionState & FoundWithState,
      })
    }

    // A link opened in the app that was already running (only the part after # changed): kept,
    // and out of the address, as at start-up.
    if (keepKinLink(hash)) {
      resetKinRedirects()
      goTo({ pathname, search })
      return
    }

    const token = pendingRiderToken()
    const code = pendingKinCode()
    if ((token === null && code === null) || status === 'loading') return
    // Not signed in and not a guest: the start screen leads to the intro or Sign in first.
    if (status === 'signedOut' && !isGuest()) return
    // Sign in sends the rider Home once the session is there; go on from Home, not before.
    if (pathname === paths.signIn || pathname === paths.intro) return

    if (token !== null && status === 'signedIn') {
      // From here the history entry carries it, so a reload still opens the rider.
      clearPendingRiderToken()
      goTo(paths.kinLink, { foundWith: token })
      return
    }
    const to = token !== null ? paths.kinLink : paths.kin
    if (firstKinRedirect(`${token ?? code}:${status}`) && pathname !== to) goTo(to)
  }, [status, pathname, search, hash, navigate])

  return null
}
