import type { Tables } from '../database.types'
import type { AvatarImage } from '../image/avatarImage'
import { supabase } from '../supabase'

/**
 * The signed-in rider's profile and photo (docs/ARCHITECTURE.md §4 to §6). Photos live in the
 * private "avatars" bucket as <rider id>/avatar-<milliseconds>.webp (or .jpg): every photo has
 * a new name, so caches never show an old one, and Storage keeps at most two per rider.
 */

export type ProfileVisibility = 'private' | 'public'
export type LocationVisibility = 'nobody' | 'kin' | 'verified' | 'everyone'

export const PROFILE_VISIBILITIES: readonly ProfileVisibility[] = ['private', 'public']
export const LOCATION_VISIBILITIES: readonly LocationVisibility[] = [
  'nobody',
  'kin',
  'verified',
  'everyone',
]

export interface MyProfile {
  id: string
  displayName: string | null
  bikeModel: string | null
  /** Only the rider sees this. */
  fuelRangeKm: number | null
  avatarPath: string | null
  profileVisibility: ProfileVisibility
  locationVisibility: LocationVisibility
}

/** What the profile form saves besides the photo. */
export type ProfileFields = Omit<MyProfile, 'id' | 'avatarPath'>

export type PhotoChange =
  { kind: 'keep' } | { kind: 'remove' } | { kind: 'new'; image: AvatarImage }

/** What went wrong (keys under profile.errors in the language files). */
export type ProfileErrorKey = 'network' | 'photoRefused' | 'unknown'

export type ProfileResult<T> = { ok: true; value: T } | { ok: false; error: ProfileErrorKey }

const BUCKET = 'avatars'

function isNetworkError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true
  if (error instanceof TypeError) return true
  const text = String((error as { message?: unknown } | null)?.message ?? '')
  return /failed to fetch|networkerror|load failed|network request failed/i.test(text)
}

const errorKey = (error: unknown): ProfileErrorKey =>
  isNetworkError(error) ? 'network' : 'unknown'

function toProfile(row: Tables<'profiles'>): MyProfile {
  return {
    id: row.id,
    displayName: row.display_name,
    bikeModel: row.bike_model,
    fuelRangeKm: row.fuel_range_km,
    avatarPath: row.avatar_path,
    profileVisibility: row.profile_visibility === 'public' ? 'public' : 'private',
    locationVisibility: (LOCATION_VISIBILITIES as readonly string[]).includes(
      row.location_visibility,
    )
      ? (row.location_visibility as LocationVisibility)
      : 'kin',
  }
}

/** The signed-in rider's whole profile, private fields included. */
export async function getMyProfile(): Promise<ProfileResult<MyProfile>> {
  try {
    const { data, error } = await supabase().rpc('my_profile')
    if (error) return { ok: false, error: errorKey(error) }
    const row = data[0]
    return row ? { ok: true, value: toProfile(row) } : { ok: false, error: 'unknown' }
  } catch (error) {
    return { ok: false, error: errorKey(error) }
  }
}

/** A new name for every photo: <rider id>/avatar-<milliseconds>.<webp|jpg>. */
export function avatarPathFor(riderId: string, image: AvatarImage, now = Date.now()): string {
  return `${riderId}/avatar-${now}.${image.extension}`
}

/**
 * Saves the profile. A new photo is uploaded first; if the profile can't be saved, it is
 * deleted again. The photo it replaces (or a removed one) is deleted once the profile no longer
 * points at it.
 */
export async function saveMyProfile(
  current: MyProfile,
  fields: ProfileFields,
  photo: PhotoChange,
): Promise<ProfileResult<MyProfile>> {
  let avatarPath = current.avatarPath
  let uploaded: string | null = null

  if (photo.kind === 'new') {
    // Make room: Storage keeps at most two photos per rider, and an earlier save may have left
    // one behind.
    await deleteAvatarFiles(current.id, { keep: current.avatarPath })
    const path = avatarPathFor(current.id, photo.image)
    const result = await uploadAvatar(path, photo.image)
    if (!result.ok) return result
    avatarPath = uploaded = path
    rememberAvatar(path, photo.image.blob)
  } else if (photo.kind === 'remove') {
    avatarPath = null
  }

  try {
    const { error } = await supabase()
      .from('profiles')
      .update({
        display_name: fields.displayName,
        bike_model: fields.bikeModel,
        fuel_range_km: fields.fuelRangeKm,
        profile_visibility: fields.profileVisibility,
        location_visibility: fields.locationVisibility,
        avatar_path: avatarPath,
      })
      .eq('id', current.id)
    if (error) throw error
  } catch (error) {
    if (uploaded) await deleteFiles([uploaded])
    return { ok: false, error: errorKey(error) }
  }

  if (current.avatarPath && current.avatarPath !== avatarPath) {
    await deleteFiles([current.avatarPath])
  }
  return { ok: true, value: { ...current, ...fields, avatarPath } }
}

async function uploadAvatar(path: string, image: AvatarImage): Promise<ProfileResult<string>> {
  try {
    const { error } = await supabase().storage.from(BUCKET).upload(path, image.blob, {
      contentType: image.blob.type,
      // The name never gets another photo, so it can be kept for a year.
      cacheControl: '31536000',
      upsert: false,
    })
    if (!error) return { ok: true, value: path }
    return { ok: false, error: isNetworkError(error) ? 'network' : 'photoRefused' }
  } catch (error) {
    return { ok: false, error: errorKey(error) }
  }
}

/** Deletes the rider's stored photos except `keep`. Best effort: leftovers go next time. */
async function deleteAvatarFiles(riderId: string, { keep }: { keep: string | null }) {
  try {
    const { data } = await supabase().storage.from(BUCKET).list(riderId)
    const paths = (data ?? [])
      .map((file) => `${riderId}/${file.name}`)
      .filter((path) => path !== keep)
    if (paths.length) await deleteFiles(paths)
  } catch {
    // The upload says whether there is room.
  }
}

async function deleteFiles(paths: string[]) {
  try {
    await supabase().storage.from(BUCKET).remove(paths)
  } catch {
    // Best effort, as above.
  }
  paths.forEach(forgetAvatar)
}

// ---------- showing photos ----------
// Photos load with the rider's session (the bucket is private; no shareable signed links).
// A name always means the same photo, so each is loaded once per visit.
const avatarUrls = new Map<string, Promise<string | null>>()

/** An address an <img> can show for a stored photo, or null if it can't be loaded. */
export function avatarUrl(path: string): Promise<string | null> {
  let url = avatarUrls.get(path)
  if (!url) {
    url = supabase()
      .storage.from(BUCKET)
      .download(path)
      .then(
        ({ data }) => (data ? URL.createObjectURL(data) : null),
        () => null,
      )
    avatarUrls.set(path, url)
    // A photo that didn't load is tried again next time.
    void url.then((loaded) => {
      if (!loaded) avatarUrls.delete(path)
    })
  }
  return url
}

/** A photo just uploaded: shown from the phone instead of loading it again. */
function rememberAvatar(path: string, blob: Blob) {
  avatarUrls.set(path, Promise.resolve(URL.createObjectURL(blob)))
}

function forgetAvatar(path: string) {
  const url = avatarUrls.get(path)
  avatarUrls.delete(path)
  void url?.then((loaded) => {
    if (loaded) URL.revokeObjectURL(loaded)
  })
}

/** Drops every photo kept for this visit (after the account is deleted). */
export function forgetAllAvatars() {
  ;[...avatarUrls.keys()].forEach(forgetAvatar)
}
