import type { BikeType } from '../../features/garage/bikeTypes'
import type { AvatarImage } from '../image/avatarImage'
import { supabase } from '../supabase'

/**
 * The rider's Garage (M4, docs/ARCHITECTURE.md §4 Garage and §5): bikes, their photos in the
 * private bike-photos bucket as <rider id>/<bike id>/<milliseconds>.webp (or .jpg), the main
 * bike, and odometer readings. Every rule (one main bike, 10 bikes, 6 photos, who sees what) is
 * the database's; this file only asks.
 */

export interface BikePhoto {
  id: string
  path: string
  /** 0 is the cover. */
  position: number
  /**
   * Its size in pixels, so Home's card has its shape from the first frame (F7). Null for photos
   * uploaded before it was stored, until the owner's app has shown them once.
   */
  width: number | null
  height: number | null
}

export interface Bike {
  id: string
  manufacturer: string | null
  model: string
  type: string | null
  cc: number | null
  isMain: boolean
  createdAt: string
  /** By position: the first is the cover. */
  photos: BikePhoto[]
  /** The latest odometer reading, if any. */
  odometerKm: number | null
}

/** What the bike form saves. */
export interface BikeFields {
  manufacturer: string | null
  model: string
  type: BikeType | null
  cc: number | null
}

/** What went wrong (keys under garage.errors in the language files). */
export type GarageErrorKey =
  'network' | 'tooMany' | 'tooManyItems' | 'notFound' | 'photoRefused' | 'suspended' | 'unknown'

export type GarageResult<T> = { ok: true; value: T } | { ok: false; error: GarageErrorKey }

const BUCKET = 'bike-photos'
const MAX_PHOTOS = 6

function isNetworkError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true
  if (error instanceof TypeError) return true
  const text = String((error as { message?: unknown } | null)?.message ?? '')
  return /failed to fetch|networkerror|load failed|network request failed/i.test(text)
}

function errorKey(error: unknown): GarageErrorKey {
  if (isNetworkError(error)) return 'network'
  const message = String((error as { message?: unknown } | null)?.message ?? '')
  if (message === 'bike.too_many') return 'tooMany'
  if (message === 'bike.not_found') return 'notFound'
  if (message === 'account.suspended') return 'suspended'
  return 'unknown'
}

/** "Manufacturer Model", as the database labels a bike. */
export function bikeLabel(bike: Pick<Bike, 'manufacturer' | 'model'>): string {
  return [bike.manufacturer, bike.model].filter(Boolean).join(' ')
}

/** A bike made from the old motorcycle text: the rider still has to complete it (D15). */
export function needsCompleting(bike: Pick<Bike, 'manufacturer' | 'type'>): boolean {
  return bike.manufacturer === null || bike.type === null
}

const BIKE_COLUMNS =
  'id, manufacturer, model, type, cc, is_main, created_at, bike_photos(id, path, position, width, height), odometer_readings(km, read_at)'

interface BikeRow {
  id: string
  manufacturer: string | null
  model: string
  type: string | null
  cc: number | null
  is_main: boolean
  created_at: string
  bike_photos: BikePhoto[] | null
  odometer_readings: { km: number; read_at: string }[] | null
}

function toBike(row: BikeRow): Bike {
  return {
    id: row.id,
    manufacturer: row.manufacturer,
    model: row.model,
    type: row.type,
    cc: row.cc,
    isMain: row.is_main,
    createdAt: row.created_at,
    photos: [...(row.bike_photos ?? [])].sort((a, b) => a.position - b.position),
    odometerKm: row.odometer_readings?.[0]?.km ?? null,
  }
}

function bikesQuery(riderId: string) {
  return supabase()
    .from('bikes')
    .select(BIKE_COLUMNS)
    .eq('owner_id', riderId)
    .order('read_at', { referencedTable: 'odometer_readings', ascending: false })
    .limit(1, { referencedTable: 'odometer_readings' })
}

/** The rider's bikes: the main bike first, then the latest added. */
export async function listMyBikes(riderId: string): Promise<GarageResult<Bike[]>> {
  try {
    const { data, error } = await bikesQuery(riderId)
      .order('is_main', { ascending: false })
      .order('created_at', { ascending: false })
    if (error) return { ok: false, error: errorKey(error) }
    return { ok: true, value: (data as unknown as BikeRow[]).map(toBike) }
  } catch (error) {
    return { ok: false, error: errorKey(error) }
  }
}

/** The rider's main bike, or null while they have none. */
export async function getMainBike(riderId: string): Promise<GarageResult<Bike | null>> {
  try {
    const { data, error } = await bikesQuery(riderId).eq('is_main', true).maybeSingle()
    if (error) return { ok: false, error: errorKey(error) }
    return { ok: true, value: data ? toBike(data as unknown as BikeRow) : null }
  } catch (error) {
    return { ok: false, error: errorKey(error) }
  }
}

/** One of the rider's bikes; 'notFound' if it isn't theirs or is gone. */
export async function getMyBike(riderId: string, bikeId: string): Promise<GarageResult<Bike>> {
  try {
    const { data, error } = await bikesQuery(riderId).eq('id', bikeId).maybeSingle()
    if (error) return { ok: false, error: errorKey(error) }
    return data
      ? { ok: true, value: toBike(data as unknown as BikeRow) }
      : { ok: false, error: 'notFound' }
  } catch (error) {
    return { ok: false, error: errorKey(error) }
  }
}

/** Adds a bike (the database makes the first one Main) and, if given, its odometer now. */
export async function addBike(
  fields: BikeFields,
  odometerKm: number | null,
): Promise<GarageResult<string>> {
  try {
    const { data, error } = await supabase().from('bikes').insert(fields).select('id').single()
    if (error) return { ok: false, error: errorKey(error) }
    if (odometerKm !== null) {
      const reading = await addOdometerReading(data.id, odometerKm)
      if (!reading.ok) return { ok: false, error: reading.error }
    }
    return { ok: true, value: data.id }
  } catch (error) {
    return { ok: false, error: errorKey(error) }
  }
}

export async function updateBike(bikeId: string, fields: BikeFields): Promise<GarageResult<void>> {
  try {
    const { error } = await supabase().from('bikes').update(fields).eq('id', bikeId)
    return error ? { ok: false, error: errorKey(error) } : { ok: true, value: undefined }
  } catch (error) {
    return { ok: false, error: errorKey(error) }
  }
}

/** Only the engine size, from the bike's page (small fixes, F9); null clears it. */
export async function setBikeCc(bikeId: string, cc: number | null): Promise<GarageResult<void>> {
  try {
    const { error } = await supabase().from('bikes').update({ cc }).eq('id', bikeId)
    return error ? { ok: false, error: errorKey(error) } : { ok: true, value: undefined }
  } catch (error) {
    return { ok: false, error: errorKey(error) }
  }
}

/** A new odometer reading (the old ones stay: the latest counts). */
export async function addOdometerReading(bikeId: string, km: number): Promise<GarageResult<void>> {
  try {
    const { error } = await supabase().from('odometer_readings').insert({ bike_id: bikeId, km })
    return error ? { ok: false, error: errorKey(error) } : { ok: true, value: undefined }
  } catch (error) {
    return { ok: false, error: errorKey(error) }
  }
}

/** Makes this bike the main one (D41). True if it changed. */
export async function setMainBike(bikeId: string): Promise<GarageResult<boolean>> {
  try {
    const { data, error } = await supabase().rpc('set_main_bike', { bike: bikeId })
    return error ? { ok: false, error: errorKey(error) } : { ok: true, value: data }
  } catch (error) {
    return { ok: false, error: errorKey(error) }
  }
}

/**
 * Deletes a bike: the row first (its photos, service items and readings go with it), then its
 * files. Files left behind by a failed removal sit in the rider's folder, where account
 * deletion still finds them.
 */
export async function deleteBike(riderId: string, bikeId: string): Promise<GarageResult<void>> {
  try {
    const { error } = await supabase().from('bikes').delete().eq('id', bikeId)
    if (error) return { ok: false, error: errorKey(error) }
  } catch (error) {
    return { ok: false, error: errorKey(error) }
  }
  try {
    const folder = `${riderId}/${bikeId}`
    const { data } = await supabase().storage.from(BUCKET).list(folder)
    const paths = (data ?? []).map((file) => `${folder}/${file.name}`)
    if (paths.length) await supabase().storage.from(BUCKET).remove(paths)
    paths.forEach(forgetPhoto)
  } catch {
    // Best effort, as above.
  }
  return { ok: true, value: undefined }
}

/** A new name for every photo: <rider id>/<bike id>/<milliseconds>.<webp|jpg>. */
export function bikePhotoPath(
  riderId: string,
  bikeId: string,
  image: AvatarImage,
  now = Date.now(),
) {
  return `${riderId}/${bikeId}/${now}.${image.extension}`
}

/** The first free place for a new photo, or null when the bike has 6. */
export function freePosition(photos: BikePhoto[]): number | null {
  for (let position = 0; position < MAX_PHOTOS; position++) {
    if (!photos.some((photo) => photo.position === position)) return position
  }
  return null
}

/** Uploads a photo (already made with makeBikePhoto) and records it on the bike, with its size. */
export async function addBikePhoto(
  riderId: string,
  bike: Pick<Bike, 'id' | 'photos'>,
  image: AvatarImage & { width: number; height: number },
): Promise<GarageResult<BikePhoto>> {
  const position = freePosition(bike.photos)
  if (position === null) return { ok: false, error: 'tooMany' }
  const path = bikePhotoPath(riderId, bike.id, image)
  try {
    const { error } = await supabase().storage.from(BUCKET).upload(path, image.blob, {
      contentType: image.blob.type,
      // The name never gets another photo, so it can be kept for a year.
      cacheControl: '31536000',
      upsert: false,
    })
    if (error) return { ok: false, error: isNetworkError(error) ? 'network' : 'photoRefused' }
  } catch (error) {
    return { ok: false, error: errorKey(error) }
  }
  try {
    const { data, error } = await supabase()
      .from('bike_photos')
      .insert({ bike_id: bike.id, path, position, width: image.width, height: image.height })
      .select('id, path, position, width, height')
      .single()
    if (error) throw error
    rememberPhoto(path, image.blob)
    return { ok: true, value: data }
  } catch (error) {
    await supabase()
      .storage.from(BUCKET)
      .remove([path])
      .catch(() => undefined)
    return { ok: false, error: errorKey(error) }
  }
}

/**
 * Stores the size of one of the rider's photos uploaded before sizes were stored (F7), the first
 * time their app shows it. Best effort: if it fails, the photo is measured again next time.
 */
export async function saveBikePhotoSize(
  photoId: string,
  width: number,
  height: number,
): Promise<void> {
  try {
    await supabase()
      .from('bike_photos')
      .update({ width: Math.round(width), height: Math.round(height) })
      .eq('id', photoId)
  } catch {
    // Measured again next time.
  }
}

/** Removes a photo: its record, then its file. */
export async function removeBikePhoto(photo: BikePhoto): Promise<GarageResult<void>> {
  try {
    const { error } = await supabase().from('bike_photos').delete().eq('id', photo.id)
    if (error) return { ok: false, error: errorKey(error) }
  } catch (error) {
    return { ok: false, error: errorKey(error) }
  }
  await supabase()
    .storage.from(BUCKET)
    .remove([photo.path])
    .catch(() => undefined)
  forgetPhoto(photo.path)
  return { ok: true, value: undefined }
}

// ---------- showing photos ----------
// Photos load with the rider's session (the bucket is private; no shareable signed links).
// A name always means the same photo, so each is loaded once per visit.
const photoUrls = new Map<string, Promise<string | null>>()
/** The addresses already made, to show a photo again at once (no frame without it). */
const madeUrls = new Map<string, string>()

/** A stored bike photo's file, or null if it can't be loaded. */
export async function downloadBikePhoto(path: string): Promise<Blob | null> {
  try {
    const { data } = await supabase().storage.from(BUCKET).download(path)
    return data ?? null
  } catch {
    return null
  }
}

/** An address an <img> can show for a stored bike photo, or null if it can't be loaded. */
export function bikePhotoUrl(path: string): Promise<string | null> {
  let url = photoUrls.get(path)
  if (!url) {
    url = downloadBikePhoto(path).then((blob) => {
      if (!blob) {
        photoUrls.delete(path)
        return null
      }
      return photoUrlFromFile(path, blob)
    })
    photoUrls.set(path, url)
  }
  return url
}

/** The address of a photo already loaded during this visit, or null. */
export function loadedBikePhotoUrl(path: string): string | null {
  return madeUrls.get(path) ?? null
}

/** An address for a photo's file found elsewhere (the phone's copy of Home's photo, F7). */
export function photoUrlFromFile(path: string, blob: Blob): string {
  const known = madeUrls.get(path)
  if (known) return known
  const url = URL.createObjectURL(blob)
  madeUrls.set(path, url)
  photoUrls.set(path, Promise.resolve(url))
  return url
}

function rememberPhoto(path: string, blob: Blob) {
  photoUrlFromFile(path, blob)
}

function forgetPhoto(path: string) {
  photoUrls.delete(path)
  madeUrls.delete(path)
}
