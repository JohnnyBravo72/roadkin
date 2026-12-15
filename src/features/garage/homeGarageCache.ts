import {
  downloadBikePhoto,
  loadedBikePhotoUrl,
  photoUrlFromFile,
  type Bike,
} from '../../lib/api/garage'
import type { BikeService } from '../../lib/api/service'

/**
 * Home's Garage card kept on this phone (F7): the main bike and its service as last loaded, and
 * its cover photo's file, so Home shows the card and the photo at once, offline too, and then
 * refreshes them. Like the main bike's type (mainBike.ts): kept with the rider's id, so another
 * account on the phone never sees them, and removed when the rider signs out (also after
 * deleting their account). Only the current cover photo is kept: its name is its Storage path,
 * which names the upload, so a new photo is a new name and replaces the old one. Never a link.
 */
export const HOME_GARAGE_STORAGE_KEY = 'roadkin.homeGarage'
/** The browser cache (Cache Storage) that holds the cover photo's file. */
export const HOME_PHOTO_CACHE = 'roadkin-home-photo'

/** What Home's card shows; null while the rider has no bikes. */
export interface KeptHomeGarage {
  bike: Bike
  service: BikeService
}

interface Stored {
  rider: string
  value: KeptHomeGarage | null
}

function looksRight(value: unknown): value is KeptHomeGarage | null {
  if (value === null) return true
  const kept = value as Partial<KeptHomeGarage> | undefined
  return (
    typeof kept?.bike?.id === 'string' &&
    Array.isArray(kept.bike.photos) &&
    Array.isArray(kept.service?.items)
  )
}

/** The card as last kept for this rider; undefined when the phone has none for them. */
export function readHomeGarage(riderId: string): { value: KeptHomeGarage | null } | undefined {
  try {
    const raw = localStorage.getItem(HOME_GARAGE_STORAGE_KEY)
    if (!raw) return undefined
    const stored = JSON.parse(raw) as Partial<Stored>
    if (stored.rider !== riderId || !looksRight(stored.value)) return undefined
    return { value: stored.value }
  } catch {
    return undefined
  }
}

/** Keeps the card as just loaded. */
export function keepHomeGarage(riderId: string, value: KeptHomeGarage | null): void {
  try {
    localStorage.setItem(
      HOME_GARAGE_STORAGE_KEY,
      JSON.stringify({ rider: riderId, value } satisfies Stored),
    )
  } catch {
    // Storage full or unavailable (private mode): Home loads it again next time.
  }
}

/** Signed out: nothing of the rider's Garage stays on the phone. */
export async function forgetHomeGarage(): Promise<void> {
  try {
    localStorage.removeItem(HOME_GARAGE_STORAGE_KEY)
  } catch {
    // Unavailable storage kept nothing.
  }
  try {
    if (typeof caches !== 'undefined') await caches.delete(HOME_PHOTO_CACHE)
  } catch {
    // As above.
  }
}

// ---------- the cover photo ----------

/** Where the photo for an <img> comes from: shown before (no fade), or just downloaded (fade). */
export interface HomePhoto {
  url: string
  /** Downloaded now: the first time on this phone, or a new photo. Fades in. */
  fresh: boolean
}

// The cache's own name for a photo: its Storage path under this app's address. It is never
// fetched; Cache Storage only needs a URL as a key.
const keyFor = (path: string) =>
  new URL(`/__roadkin/home-photo/${encodeURIComponent(path)}`, location.origin).href

async function openCache(): Promise<Cache | null> {
  try {
    return typeof caches === 'undefined' ? null : await caches.open(HOME_PHOTO_CACHE)
  } catch {
    return null
  }
}

async function readKept(path: string): Promise<Blob | null> {
  const cache = await openCache()
  if (!cache) return null
  try {
    const response = await cache.match(keyFor(path))
    return response ? await response.blob() : null
  } catch {
    return null
  }
}

/** Keeps this photo and only this one. */
async function keep(path: string, blob: Blob): Promise<void> {
  const cache = await openCache()
  if (!cache) return
  const key = keyFor(path)
  try {
    for (const request of await cache.keys()) {
      if (request.url !== key) await cache.delete(request)
    }
    if (!(await cache.match(key))) {
      await cache.put(key, new Response(blob, { headers: { 'content-type': blob.type } }))
    }
  } catch {
    // Not kept: downloaded again next time.
  }
}

/** The cover photo already shown during this visit, at once; null if it hasn't been. */
export function homePhotoNow(path: string): HomePhoto | null {
  const url = loadedBikePhotoUrl(path)
  return url ? { url, fresh: false } : null
}

/**
 * The cover photo: from this visit, else from the phone, else downloaded (and then kept). Null
 * when it can't be had (offline, and never kept).
 */
export async function homePhoto(path: string): Promise<HomePhoto | null> {
  const shown = loadedBikePhotoUrl(path)
  if (shown) {
    // Shown elsewhere first (the Garage): keep it for Home's next start.
    void fetch(shown)
      .then((response) => response.blob())
      .then((blob) => keep(path, blob))
      .catch(() => undefined)
    return { url: shown, fresh: false }
  }
  const kept = await readKept(path)
  if (kept) return { url: photoUrlFromFile(path, kept), fresh: false }
  const blob = await downloadBikePhoto(path)
  if (!blob) return null
  void keep(path, blob)
  return { url: photoUrlFromFile(path, blob), fresh: true }
}
