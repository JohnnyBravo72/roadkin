import { useEffect, useSyncExternalStore } from 'react'
import type { IconName } from '../../components/icons/iconNames'
import { getMainBike } from '../../lib/api/garage'
import { useAuth } from '../auth/authContext'
import { bikeTypeIcon } from './bikeTypes'

/**
 * The main bike's type, kept on this phone (D41): the Ride button shows it at once, offline
 * too, and changes the moment the Garage or Home sees another main bike. Kept with the rider's
 * id, so another account on the same phone never sees it; signing out removes it.
 */
export const MAIN_BIKE_STORAGE_KEY = 'roadkin.mainBike'

interface Stored {
  rider: string
  /** null: no bikes, or a bike without a type. */
  type: string | null
}

const listeners = new Set<() => void>()
let snapshot: Stored | null | undefined

function read(): Stored | null {
  try {
    const raw = localStorage.getItem(MAIN_BIKE_STORAGE_KEY)
    if (!raw) return null
    const value = JSON.parse(raw) as Partial<Stored>
    return typeof value.rider === 'string' &&
      (typeof value.type === 'string' || value.type === null)
      ? { rider: value.rider, type: value.type }
      : null
  } catch {
    return null
  }
}

function getSnapshot(): Stored | null {
  if (snapshot === undefined) snapshot = read()
  return snapshot
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function set(value: Stored | null) {
  const current = getSnapshot()
  if (current?.rider === value?.rider && current?.type === value?.type) return
  snapshot = value
  try {
    if (value) localStorage.setItem(MAIN_BIKE_STORAGE_KEY, JSON.stringify(value))
    else localStorage.removeItem(MAIN_BIKE_STORAGE_KEY)
  } catch {
    // Storage unavailable (private mode): right for this visit, looked up again next time.
  }
  listeners.forEach((listener) => listener())
}

/** The rider's main bike as just loaded: its type, or null when they have no bikes. */
export function rememberMainBike(riderId: string, bike: { type: string | null } | null): void {
  set({ rider: riderId, type: bike?.type ?? null })
}

/** Signed out: nothing of the rider's stays on the phone. */
export function forgetMainBike(): void {
  set(null)
}

/** For tests: read the phone's storage again. */
export function resetMainBikeForTests(): void {
  snapshot = undefined
}

/**
 * The Ride button's icon: the signed-in rider's main bike type, or the generic motorcycle. Asks
 * the database once when the phone doesn't know yet (a new phone, another account).
 */
export function useRideIcon(): IconName {
  const { status, user } = useAuth()
  const stored = useSyncExternalStore(subscribe, getSnapshot, () => null)
  const riderId = status === 'signedIn' ? (user?.id ?? null) : null
  const known = riderId !== null && stored?.rider === riderId

  useEffect(() => {
    if (!riderId || known) return
    let current = true
    void getMainBike(riderId).then((result) => {
      if (current && result.ok) rememberMainBike(riderId, result.value)
    })
    return () => {
      current = false
    }
  }, [riderId, known])

  return known ? bikeTypeIcon(stored.type) : 'moto'
}
