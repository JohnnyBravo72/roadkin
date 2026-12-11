import { useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router'
import type { NavDirectionState } from '../../app/navDirection'
import { paths, rideOutPath } from '../../app/paths'
import { useAuth } from '../auth/authContext'
import { clearPendingRideId, pendingRideId } from './pendingRide'

/**
 * Takes a rider who opened a ride-out link back to that ride once they are signed in: a visitor
 * sees the link preview, signs in (through the intro if needed), and lands on the ride rather
 * than on Home. Once only; the rest of the app stays usable.
 */
export function PendingRideRedirect() {
  const { status } = useAuth()
  const { pathname } = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    const id = pendingRideId()
    if (id === null || status !== 'signedIn') return
    // Sign in sends the rider Home once the session is there; go on from Home, not before.
    if (pathname === paths.signIn || pathname === paths.intro) return
    clearPendingRideId()
    const to = rideOutPath(id)
    if (pathname !== to) {
      void navigate(to, {
        replace: true,
        state: { navDirection: 'none' } satisfies NavDirectionState,
      })
    }
  }, [status, pathname, navigate])

  return null
}
