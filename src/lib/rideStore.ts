/**
 * Recordings kept on the phone (M8 task 3): the one that runs, and finished ones waiting to be sent.
 * IndexedDB, because a long ride has tens of thousands of points. A ride is a small record, written
 * over every few seconds, and its points in batches, only ever added to. So a phone that dies loses
 * a few seconds.
 *
 * It holds where the rider was: gone once the ride is sent or discarded, and on sign-out.
 */
const NAME = 'roadkin.rides'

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
export async function keepRide<R extends { id: string }>(ride: R, newPoints: readonly unknown[]) {
  await run('readwrite', (rides, points) => {
    rides.put(ride)
    if (newPoints.length) points.add({ ride: ride.id, batch: newPoints })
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

/** Signing out, or deleting the account: nothing about where the rider was stays on the phone. */
export async function forgetKeptRides(): Promise<void> {
  if (typeof indexedDB === 'undefined') return
  try {
    await run('readwrite', (rides, points) => {
      rides.clear()
      points.clear()
    })
  } catch {
    // Nothing was kept.
  }
}
