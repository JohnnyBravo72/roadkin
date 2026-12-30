import type { Tables } from '../database.types'
import type { AvatarImage } from '../image/avatarImage'
import { supabase } from '../supabase'
import { isSuspended } from './kin'

/**
 * The signed-in rider's profile and photo (docs/ARCHITECTURE.md §4 to §6). Photos live in the
 * private "avatars" bucket as <rider id>/avatar-<milliseconds>.webp (or .jpg): every photo has
 * a new name, so caches never show an old one, and Storage keeps at most two per rider.
 */

export type ProfileVisibility = 'private' | 'public'
/** Who sees the rider's quest progress and badges ('kin' = their friends). */
export type QuestProgressVisibility = 'nobody' | 'kin' | 'everyone'
/** Who can find the rider (decision O): by search, only by full @handle / link / QR, or nobody. */
export type FindableBy = 'everyone' | 'link' | 'nobody'
/** Who sees the rider's bikes ('everyone' = everyone who may see their profile; D38). */
export type BikesVisibility = 'nobody' | 'kin' | 'everyone'
/** Who sees the rider's recorded rides (RK-208, D38). */
export type RidesVisibility = 'nobody' | 'kin'

export const PROFILE_VISIBILITIES: readonly ProfileVisibility[] = ['private', 'public']
export const QUEST_PROGRESS_VISIBILITIES: readonly QuestProgressVisibility[] = [
  'nobody',
  'kin',
  'everyone',
]
export const FINDABLE_BY: readonly FindableBy[] = ['everyone', 'link', 'nobody']
export const BIKES_VISIBILITIES: readonly BikesVisibility[] = ['nobody', 'kin', 'everyone']
export const RIDES_VISIBILITIES: readonly RidesVisibility[] = ['nobody', 'kin']

export interface MyProfile {
  id: string
  displayName: string | null
  /** Lower case, without the @. */
  handle: string
  /** When the rider last picked their handle; null while it is the generated one. */
  handleChangedAt: string | null
  avatarPath: string | null
  profileVisibility: ProfileVisibility
  questProgressVisibility: QuestProgressVisibility
  findableBy: FindableBy
  bikesVisibility: BikesVisibility
  ridesVisibility: RidesVisibility
  /** Others get the rider's routes without anything within 500 m of a start or end (RK-207). */
  hideRideEnds: boolean
  /** When "Can riders find you by name?" was answered (D13); null: the app asks once. */
  findMeAskedAt: string | null
  /** When the rider said they are 16 or older (D77); null: the app asks once, before anything. */
  ageConfirmedAt: string | null
  /** Settings › Privacy › Direct messages (M7 task 13): off, nobody can write to the rider. */
  directMessages: boolean
}

/** What Edit profile saves besides the photo and the @handle. */
export type ProfileFields = Pick<MyProfile, 'displayName'>

/** The settings under Settings › Privacy, each saved on its own. */
export type PrivacySettings = Pick<
  MyProfile,
  | 'profileVisibility'
  | 'questProgressVisibility'
  | 'findableBy'
  | 'bikesVisibility'
  | 'ridesVisibility'
>

export type PhotoChange =
  { kind: 'keep' } | { kind: 'remove' } | { kind: 'new'; image: AvatarImage }

/** What went wrong (keys under profile.errors in the language files). */
export type ProfileErrorKey = 'network' | 'photoRefused' | 'suspended' | 'unknown'

/** Why the database refused an @handle (set_handle(): 'profile.handle_format' and so on). */
export type HandleErrorKey = 'handleFormat' | 'handleReserved' | 'handleTooSoon' | 'handleTaken'

export type ProfileResult<T> = { ok: true; value: T } | { ok: false; error: ProfileErrorKey }

const BUCKET = 'avatars'

function isNetworkError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true
  if (error instanceof TypeError) return true
  const text = String((error as { message?: unknown } | null)?.message ?? '')
  return /failed to fetch|networkerror|load failed|network request failed/i.test(text)
}

const errorKey = (error: unknown): ProfileErrorKey =>
  isNetworkError(error) ? 'network' : isSuspended(error) ? 'suspended' : 'unknown'

function oneOf<T extends string>(choices: readonly T[], value: string, fallback: T): T {
  return (choices as readonly string[]).includes(value) ? (value as T) : fallback
}

function toProfile(row: Tables<'profiles'>): MyProfile {
  return {
    id: row.id,
    displayName: row.display_name,
    handle: row.handle,
    handleChangedAt: row.handle_changed_at,
    avatarPath: row.avatar_path,
    profileVisibility: row.profile_visibility === 'public' ? 'public' : 'private',
    // The database also allows 'verified' (riders RoadKin has verified), which R1 doesn't offer:
    // shown as friends, the nearest smaller circle, until the rider picks again.
    questProgressVisibility: oneOf(
      QUEST_PROGRESS_VISIBILITIES,
      row.quest_progress_visibility,
      'kin',
    ),
    findableBy: oneOf(FINDABLE_BY, row.findable_by, 'link'),
    bikesVisibility: oneOf(BIKES_VISIBILITIES, row.bikes_visibility, 'nobody'),
    ridesVisibility: oneOf(RIDES_VISIBILITIES, row.rides_visibility, 'nobody'),
    hideRideEnds: row.hide_ride_ends !== false,
    findMeAskedAt: row.find_me_asked_at,
    ageConfirmedAt: row.age_confirmed_at,
    directMessages: row.direct_messages !== false,
  }
}

/** "I'm 16 or older" (D77): kept on the account, once. */
export async function confirmAge(): Promise<ProfileResult<null>> {
  try {
    const { error } = await supabase().rpc('confirm_age')
    return error ? { ok: false, error: errorKey(error) } : { ok: true, value: null }
  } catch (error) {
    return { ok: false, error: errorKey(error) }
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

/** The name alone, for a rider who has none yet (Ask once). */
export async function saveDisplayName(
  riderId: string,
  displayName: string,
): Promise<ProfileResult<null>> {
  try {
    const { error } = await supabase()
      .from('profiles')
      .update({ display_name: displayName })
      .eq('id', riderId)
    return error ? { ok: false, error: errorKey(error) } : { ok: true, value: null }
  } catch (error) {
    return { ok: false, error: errorKey(error) }
  }
}

const PRIVACY_COLUMNS = {
  profileVisibility: 'profile_visibility',
  questProgressVisibility: 'quest_progress_visibility',
  findableBy: 'findable_by',
  bikesVisibility: 'bikes_visibility',
  ridesVisibility: 'rides_visibility',
} as const satisfies Record<keyof PrivacySettings, keyof Tables<'profiles'>>

/** Saves one or more privacy settings (each a column the rider may update on their own row). */
export async function savePrivacy(
  riderId: string,
  change: Partial<PrivacySettings>,
): Promise<ProfileResult<void>> {
  const values: Partial<Record<(typeof PRIVACY_COLUMNS)[keyof PrivacySettings], string>> = {}
  for (const key of Object.keys(change) as (keyof PrivacySettings)[]) {
    const value = change[key]
    if (value !== undefined) values[PRIVACY_COLUMNS[key]] = value
  }
  try {
    const { error } = await supabase().from('profiles').update(values).eq('id', riderId)
    return error ? { ok: false, error: errorKey(error) } : { ok: true, value: undefined }
  } catch (error) {
    return { ok: false, error: errorKey(error) }
  }
}

export type PrivacySwitch = 'directMessages' | 'hideRideEnds'

/** Direct messages, or Hide ride start and end: columns the rider may change on their own row. */
export async function savePrivacySwitch(
  riderId: string,
  setting: PrivacySwitch,
  on: boolean,
): Promise<ProfileResult<void>> {
  try {
    const { error } = await supabase()
      .from('profiles')
      .update(setting === 'directMessages' ? { direct_messages: on } : { hide_ride_ends: on })
      .eq('id', riderId)
    return error ? { ok: false, error: errorKey(error) } : { ok: true, value: undefined }
  } catch (error) {
    return { ok: false, error: errorKey(error) }
  }
}

/**
 * The answer to "Can riders find you by name?" (Ask once, D13): yes makes the rider findable by
 * everyone; no (or closing the card) keeps what they have. Either way it is never asked again.
 * Returns Who can find me as it now is.
 */
export async function answerFindMe(findMe: boolean): Promise<ProfileResult<FindableBy>> {
  try {
    const { data, error } = await supabase().rpc('answer_find_me', { find_me: findMe })
    if (error) return { ok: false, error: errorKey(error) }
    return { ok: true, value: oneOf(FINDABLE_BY, data, 'link') }
  } catch (error) {
    return { ok: false, error: errorKey(error) }
  }
}

const HANDLE_ERRORS: Record<string, HandleErrorKey> = {
  'profile.handle_format': 'handleFormat',
  'profile.handle_reserved': 'handleReserved',
  'profile.handle_too_soon': 'handleTooSoon',
  'profile.handle_taken': 'handleTaken',
}

/**
 * Picks the rider's @handle (set_handle(): lower case, a leading @ dropped, at most once every
 * 30 days once picked). Returns the handle as saved.
 */
export async function setHandle(
  handle: string,
): Promise<{ ok: true; value: string } | { ok: false; error: HandleErrorKey | ProfileErrorKey }> {
  try {
    const { data, error } = await supabase().rpc('set_handle', { handle })
    if (error) {
      const rule = HANDLE_ERRORS[String((error as { message?: unknown }).message)]
      return { ok: false, error: rule ?? errorKey(error) }
    }
    return { ok: true, value: data }
  } catch (error) {
    return { ok: false, error: errorKey(error) }
  }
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
