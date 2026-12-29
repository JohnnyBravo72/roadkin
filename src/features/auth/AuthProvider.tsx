import { useEffect, useState, type ReactNode } from 'react'
import { onAuthChange } from '../../lib/api/auth'
import { forgetMine } from '../../lib/kept/kept'
import { hasSupabaseConfig } from '../../lib/supabase'
import { forgetContacts } from '../contacts/keptContacts'
import { forgetHomeGarage } from '../garage/homeGarageCache'
import { forgetMainBike } from '../garage/mainBike'
import { endPushOnThisPhone } from '../push/thisPhone'
import { forgetRides } from '../rideOut/knownRides'
import { forgetRideArea } from '../rideOut/rideArea'
import { forgetRiding } from '../riding/keptRiding'
import { forgetMedicalInfo } from '../sos/medical'
import { AuthContext, type AuthState } from './authContext'
import { setGuest } from './guest'
import { useAccountLanguage } from './useAccountLanguage'

/** Follows the Supabase session: signed in, signed out, or still reading it at start-up. */
export function AuthProvider({ children }: { children: ReactNode }) {
  // Without Supabase settings (never in a real build) the app still works for guests.
  const [state, setState] = useState<AuthState>(() =>
    hasSupabaseConfig() ? { status: 'loading', user: null } : { status: 'signedOut', user: null },
  )

  useEffect(() => {
    if (!hasSupabaseConfig()) return
    let last: string | null = null
    return onAuthChange((user) => {
      // Another account without a sign-out between: the last one's things go too.
      if (user && last && user.id !== last) forgetMine()
      last = user?.id ?? null
      // A signed-in rider is no longer a guest.
      if (user) setGuest(false)
      // Signed out (also after deleting the account): what the app keeps of the rider's own
      // (quests under way), the main bike's type (the Ride button),
      // Home's Garage card with its photo, the area picked for ride-outs near you and the rides
      // the phone knows don't stay on it.
      else {
        forgetMine()
        forgetMainBike()
        void forgetHomeGarage()
        forgetRideArea()
        forgetRides()
        forgetRiding()
        // Health data stays with whoever typed it (D35).
        forgetMedicalInfo()
        forgetContacts()
        // Its notifications were for the rider who just left.
        void endPushOnThisPhone()
      }
      setState(user ? { status: 'signedIn', user } : { status: 'signedOut', user: null })
    })
  }, [])

  // Auth emails come in the language saved on the account.
  useAccountLanguage(state.user)

  return <AuthContext value={state}>{children}</AuthContext>
}
