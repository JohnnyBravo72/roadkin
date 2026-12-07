import { useCallback, useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import type { NavDirectionState } from '../../app/navDirection'
import { riderPath } from '../../app/paths'
import { sheetIdOf } from '../../components/sheet/sheetHistory'
import type { KinApiResult, KinErrorKey } from '../../lib/api/kin'
import { riderByLink, type RiderCard } from '../../lib/api/kinRequests'
import type { FoundWithState } from './riderLink'

/**
 * - idle: no token yet
 * - opening: asking the database, or on the way to the rider's screen
 * - own: the rider's own link
 * - unavailable: it leads nowhere for this rider, whatever the reason
 */
export type OpenRiderLink =
  { status: 'idle' | 'opening' | 'own' | 'unavailable' } | { status: 'error'; error: KinErrorKey }

/**
 * Opens the rider behind a personal link or QR: their screen takes this one's place in history,
 * and the token goes along in the history entry, never in an address. Waits while a sheet is open
 * over the screen, so it can't take a rider out of SOS.
 */
export function useOpenRiderLink(token: string | null): OpenRiderLink & { retry: () => void } {
  const navigate = useNavigate()
  const sheetOpen = sheetIdOf(useLocation().state) !== undefined
  const [attempt, setAttempt] = useState(0)
  const request = token === null ? null : `${token}#${attempt}`
  // The answer is kept with the request it answers, so a new token never shows an old answer.
  const [answer, setAnswer] = useState<{
    request: string
    result: KinApiResult<RiderCard | null>
  } | null>(null)

  useEffect(() => {
    if (token === null || request === null) return
    let current = true
    void riderByLink(token).then((result) => {
      if (current) setAnswer({ request, result })
    })
    return () => {
      current = false
    }
  }, [token, request])

  const result = answer !== null && answer.request === request ? answer.result : null
  const rider = result?.ok ? result.value : null
  const foundId = rider && rider.relationship !== 'self' ? rider.id : null

  useEffect(() => {
    if (token === null || foundId === null || sheetOpen) return
    void navigate(riderPath(foundId), {
      replace: true,
      state: { foundWith: token, navDirection: 'forward' } satisfies FoundWithState &
        NavDirectionState,
    })
  }, [token, foundId, sheetOpen, navigate])

  const retry = useCallback(() => setAttempt((n) => n + 1), [])
  if (token === null) return { status: 'idle', retry }
  if (result === null || foundId !== null) return { status: 'opening', retry }
  if (!result.ok) return { status: 'error', error: result.error, retry }
  return { status: rider ? 'own' : 'unavailable', retry }
}
