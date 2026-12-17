import { useCallback, useEffect, useState } from 'react'

export interface SosPosition {
  lat: number
  lng: number
  /** Metres: the phone is within this of the point, most of the time. */
  accuracyM: number
}

export type SosPositionState =
  /** The phone hasn't allowed location yet: the rider taps to be asked. */
  | { status: 'ask' }
  | { status: 'locating' }
  | { status: 'found'; position: SosPosition }
  | { status: 'denied' }
  | { status: 'unavailable' }

/**
 * Where the phone is, as exactly as it can say, for as long as the SOS sheet is open. Only shown on
 * this phone; nothing is stored or sent. With location already allowed it starts by itself.
 * Otherwise it waits for a tap: the phone's own question must not cover Call 112 unasked.
 */
export function useSosPosition(): { state: SosPositionState; locate: () => void } {
  const [state, setState] = useState<SosPositionState>(() =>
    'geolocation' in navigator ? { status: 'ask' } : { status: 'unavailable' },
  )
  const [watching, setWatching] = useState(false)

  useEffect(() => {
    if (!('geolocation' in navigator) || !navigator.permissions) return
    let current = true
    navigator.permissions
      .query({ name: 'geolocation' })
      .then((permission) => {
        if (!current) return
        if (permission.state === 'granted') setWatching(true)
        else if (permission.state === 'denied') setState({ status: 'denied' })
      })
      .catch(() => {})
    return () => {
      current = false
    }
  }, [])

  useEffect(() => {
    if (!watching) return
    const id = navigator.geolocation.watchPosition(
      ({ coords }) => {
        setState({
          status: 'found',
          position: { lat: coords.latitude, lng: coords.longitude, accuracyM: coords.accuracy },
        })
      },
      (error) => {
        const denied = error.code === error.PERMISSION_DENIED
        // A position already shown stays: a moment without GPS doesn't move the rider.
        setState((last) =>
          denied
            ? { status: 'denied' }
            : last.status === 'found'
              ? last
              : { status: 'unavailable' },
        )
        if (denied) setWatching(false)
      },
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 30_000 },
    )
    return () => navigator.geolocation.clearWatch(id)
  }, [watching])

  const locate = useCallback(() => {
    setState({ status: 'locating' })
    setWatching(true)
  }, [])

  const shown: SosPositionState =
    watching && state.status === 'ask' ? { status: 'locating' } : state
  return { state: shown, locate }
}
