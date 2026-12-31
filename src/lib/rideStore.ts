/**
 * Recordings kept on the phone (M8 task 3): the one that runs, and finished ones waiting to be sent.
 * IndexedDB, because a long ride has tens of thousands of points. A ride is a small record, written
 * over every few seconds, and its points in batches, only ever added to. So a phone that dies loses
 * a few seconds.
 *
 * It holds where the rider was: gone once the ride is sent or discarded, and when the rider signs out
 * knowing it (AccountCard). Signed out without choosing to, the rides stay for that rider only, at
 * most KEPT_FOR_MS after their end.
 */
const NAME = 'roadkin.rides'
/** The server takes a ride a little longer than this (*_rides_sent_later.sql). */
export const KEPT_FOR_MS = 30 * 24 * 3_600_000

/** What every kept ride has; the rest is the recorder's. */
export interface Kept {
  id: string
  riderId: string
  startedAt: number
  endedAt: number | null
}

let opening: Promise<IDBDatabase> | null = null

function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(NAME, 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore('rides', { keyPath: 'id' })
      request.result
        .createObjectStore('points', { autoIncrement: true })
        .createIndex('ride', 'ride')
    }
    request.onsuccess = () => {
      // The phone closed it (low on storage, or cleared): opened again next time.
      request.result.onclose = () => (opening = null)
      resolve(request.result)
    }
    request.onerror = () => reject(request.error ?? new Error('indexedDB'))
  }).catch((error: unknown) => {
    opening = null
    throw error
  })
  return opening
}

async function run<T>(
  mode: IDBTransactionMode,
  work: (rides: IDBObjectStore, points: IDBObjectStore) => IDBRequest<T> | void,
): Promise<T | undefined> {
  const db = await open()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['rides', 'points'], mode)
    const request = work(tx.objectStore('rides'), tx.objectStore('points'))
    tx.oncomplete = () => resolve(request ? request.result : undefined)
    tx.onerror = tx.onabort = () => reject(tx.error ?? new Error('indexedDB'))
  })
}

/** Keeps the ride as it stands, with the points that came since the last time. */
export async function keepRide<R extends Kept>(ride: R, newPoints: readonly unknown[]) {
  await run('readwrite', (rides, points) => {
    rides.put(ride)
    if (newPoints.length) points.add({ ride: ride.id, batch: newPoints })
  })
}

/** Keeps the ride with only these points: what it had besides is deleted. */
export async function rewriteRide<R extends Kept>(ride: R, itsPoints: readonly unknown[]) {
  await run('readwrite', (rides, points) => {
    rides.put(ride)
    const cursor = points.index('ride').openKeyCursor(ride.id)
    cursor.onsuccess = () => {
      if (cursor.result) {
        points.delete(cursor.result.primaryKey)
        cursor.result.continue()
      } else points.add({ ride: ride.id, batch: itsPoints })
    }
  })
}

export async function keptRides<R>(): Promise<R[]> {
  return ((await run('readonly', (rides) => rides.getAll())) ?? []) as R[]
}

export async function keptPoints<P>(rideId: string): Promise<P[]> {
  const batches = await run('readonly', (_, points) => points.index('ride').getAll(rideId))
  return ((batches ?? []) as { batch: P[] }[]).flatMap(({ batch }) => batch)
}

export async function dropRide(rideId: string): Promise<void> {
  await run('readwrite', (rides, points) => {
    rides.delete(rideId)
    const cursor = points.index('ride').openKeyCursor(rideId)
    cursor.onsuccess = () => {
      if (!cursor.result) return
      points.delete(cursor.result.primaryKey)
      cursor.result.continue()
    }
  })
}

async function dropWhere(gone: (ride: Kept) => boolean): Promise<void> {
  if (typeof indexedDB === 'undefined') return
  try {
    for (const ride of await keptRides<Kept>()) if (gone(ride)) await dropRide(ride.id)
  } catch {
    // No storage, so nothing was kept.
  }
}

/** The rider chose to sign out, or deleted the account. Another rider's rides aren't touched. */
export const forgetRidesOf = (riderId: string) => dropWhere((ride) => ride.riderId === riderId)

/** Whoever they belong to and whoever is signed in: too old to send. */
export const forgetOldRides = (now: number) =>
  dropWhere((ride) => (ride.endedAt ?? ride.startedAt) < now - KEPT_FOR_MS)
