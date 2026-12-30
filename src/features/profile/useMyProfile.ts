import { useCallback, useEffect, useState } from 'react'
import { useLastReady } from '../../lib/kept/useKept'
import { useProfileVersion } from './profileChanged'
import { getMyProfile, type MyProfile, type ProfileErrorKey } from '../../lib/api/profile'

export type MyProfileState =
  | { status: 'loading' }
  | { status: 'ready'; profile: MyProfile }
  | { status: 'error'; error: ProfileErrorKey }

const LOADING: MyProfileState = { status: 'loading' }

/** Loads the signed-in rider's profile; `retry` loads it again after an error. */
export function useMyProfile(riderId: string): { state: MyProfileState; retry: () => void } {
  const [attempt, setAttempt] = useState(0)
  // Changed elsewhere: asked again, with the last answer on screen meanwhile.
  const version = useProfileVersion()
  // Each answer is kept with the request it answers, so a new rider or a retry shows loading
  // until its own answer arrives.
  const request = `${riderId}#${attempt}`
  const [answer, setAnswer] = useState<{ request: string; state: MyProfileState } | null>(null)

  useEffect(() => {
    let current = true
    void getMyProfile().then((result) => {
      if (!current) return
      setAnswer({
        request,
        state: result.ok
          ? { status: 'ready', profile: result.value }
          : { status: 'error', error: result.error },
      })
    })
    return () => {
      current = false
    }
  }, [request, version])

  const retry = useCallback(() => setAttempt((n) => n + 1), [])
  const state = answer?.request === request ? answer.state : LOADING
  return { state: useLastReady(`profile:${riderId}`, state), retry }
}
