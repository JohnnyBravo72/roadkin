import { useEffect, useRef, useState } from 'react'
import { getMyProfile, type MyProfile } from '../../lib/api/profile'
import { useAuth } from '../auth/authContext'
import { nameAsked } from './nameAsked'

/**
 * Whether to show Ask once (D13) now, and for which profile: once per account, while
 * `find_me_asked_at` or `age_confirmed_at` (D77) is empty, or the rider has no name and wasn't
 * asked for one on this phone. The profile is read once per signed-in rider and app start; if it
 * can't be read (offline), the question waits for the next start. `done` hides it for the rest
 * of this visit, also when the answer couldn't be saved.
 */
export function useAskOnce(active: boolean): { profile: MyProfile | null; done: () => void } {
  const { status, user } = useAuth()
  const riderId = status === 'signedIn' ? (user?.id ?? null) : null
  const [waiting, setWaiting] = useState<MyProfile | null>(null)
  const [doneFor, setDoneFor] = useState<string | null>(null)
  const checked = useRef<string | null>(null)

  useEffect(() => {
    if (riderId === null || checked.current === riderId) return
    checked.current = riderId
    // No cancelling: the answer carries its rider, and only the signed-in rider's is shown.
    void getMyProfile().then((result) => {
      if (
        result.ok &&
        result.value.id === riderId &&
        (!result.value.findMeAskedAt ||
          !result.value.ageConfirmedAt ||
          (result.value.displayName === null && !nameAsked(riderId)))
      ) {
        setWaiting(result.value)
      }
    })
  }, [riderId])

  const profile =
    active && waiting !== null && waiting.id === riderId && doneFor !== riderId ? waiting : null
  return { profile, done: () => setDoneFor(riderId) }
}
