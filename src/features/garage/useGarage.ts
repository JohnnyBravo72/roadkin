import { useCallback, useEffect, useState } from 'react'
import {
  getMainBike,
  getMyBike,
  listMyBikes,
  type Bike,
  type GarageErrorKey,
  type GarageResult,
} from '../../lib/api/garage'
import {
  getBikeService,
  getServiceItem,
  type BikeService,
  type ServiceItem,
} from '../../lib/api/service'
import { useLastReady } from '../../lib/kept/useKept'
import { keepHomeGarage, readHomeGarage, type KeptHomeGarage } from './homeGarageCache'
import { rememberMainBike } from './mainBike'

export type Loaded<T> =
  { status: 'loading' } | { status: 'ready'; value: T } | { status: 'error'; error: GarageErrorKey }

function useLoad<T>(key: string, load: () => Promise<GarageResult<T>>) {
  const [attempt, setAttempt] = useState(0)
  const request = `${key}#${attempt}`
  // Each answer is kept with the request it answers, so a reload shows loading until its own.
  const [answer, setAnswer] = useState<{ request: string; state: Loaded<T> } | null>(null)

  useEffect(() => {
    let current = true
    void load().then((result) => {
      if (!current) return
      setAnswer({
        request,
        state: result.ok
          ? { status: 'ready', value: result.value }
          : { status: 'error', error: result.error },
      })
    })
    return () => {
      current = false
    }
    // `load` changes with its inputs, which `request` already names.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request])

  const reload = useCallback(() => setAttempt((n) => n + 1), [])
  return {
    state: answer?.request === request ? answer.state : ({ status: 'loading' } as const),
    reload,
  }
}

/** The signed-in rider's bikes, the main bike first. */
export function useMyBikes(riderId: string) {
  const { state, reload } = useLoad<Bike[]>(`bikes:${riderId}`, async () => {
    const result = await listMyBikes(riderId)
    if (result.ok) rememberMainBike(riderId, result.value.find((bike) => bike.isMain) ?? null)
    return result
  })
  return { state: useLastReady<Loaded<Bike[]>>(`bikes:${riderId}`, state), reload }
}

/** One of the signed-in rider's bikes. */
export function useMyBike(riderId: string, bikeId: string) {
  return useLoad<Bike>(`bike:${riderId}:${bikeId}`, async () => {
    const result = await getMyBike(riderId, bikeId)
    if (result.ok && result.value.isMain) rememberMainBike(riderId, result.value)
    return result
  })
}

/** A bike's service items with what is due, the most urgent first. */
export function useBikeService(bikeId: string) {
  return useLoad<BikeService>(`service:${bikeId}`, () => getBikeService(bikeId))
}

/** One service item, to edit. */
export function useServiceItem(itemId: string) {
  return useLoad<ServiceItem>(`service-item:${itemId}`, () => getServiceItem(itemId))
}

/** Home's Garage card: the main bike, and its service (empty if it has none or didn't load). */
export type HomeGarage = KeptHomeGarage

/**
 * Home's Garage card: the main bike and its service, or null while the rider has no bikes. Shown
 * at once as the phone kept it (F7), then loaded again and kept; while that load runs, or if it
 * fails (offline), the kept card stays.
 */
export function useHomeGarage(riderId: string) {
  const [kept] = useState(() => ({ riderId, card: readHomeGarage(riderId) }))
  const loaded = useLoad<HomeGarage | null>(`home-garage:${riderId}`, async () => {
    const main = await getMainBike(riderId)
    if (!main.ok) return main
    rememberMainBike(riderId, main.value)
    let value: HomeGarage | null = null
    if (main.value) {
      const service = await getBikeService(main.value.id)
      value = {
        bike: main.value,
        service: service.ok ? service.value : { items: [], odometerCheck: false },
      }
    }
    keepHomeGarage(riderId, value)
    return { ok: true, value }
  })
  if (loaded.state.status !== 'ready' && kept.riderId === riderId && kept.card) {
    return { state: { status: 'ready', value: kept.card.value } as const, reload: loaded.reload }
  }
  return loaded
}
