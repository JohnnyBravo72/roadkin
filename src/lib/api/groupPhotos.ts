import type { AvatarImage } from '../image/avatarImage'
import { supabase } from '../supabase'
import { editGroup, setGroupPhoto, type GroupResult } from './groups'

/**
 * A group's photo (M7 task 9, D71; supabase/migrations/*_group_details.sql): re-encoded on the
 * phone like a profile photo (512 × 512, no EXIF or GPS), kept in the private bucket
 * "group-photos" in its uploader's folder, <rider id>/<group id>/<milliseconds>.<webp|jpg>, so it
 * goes with their account. Two files at most per group in a folder: the photo and the one
 * replacing it.
 */
const BUCKET = 'group-photos'

export type GroupPhotoChange =
  { kind: 'keep' } | { kind: 'remove' } | { kind: 'new'; image: AvatarImage }

/** A new name for every photo, so no cache ever shows an old one. */
export function groupPhotoPathFor(
  riderId: string,
  groupId: string,
  image: AvatarImage,
  now = Date.now(),
): string {
  return `${riderId}/${groupId}/${now}.${image.extension}`
}

const isNetworkError = (error: unknown) =>
  error instanceof TypeError ||
  /failed to fetch|networkerror|load failed|network request failed/i.test(
    String((error as { message?: unknown } | null)?.message ?? ''),
  )

/** Deletes the rider's files for this group except `keep`. Best effort: leftovers go next time. */
async function tidyFolder(riderId: string, groupId: string, keep: string | null) {
  try {
    const folder = `${riderId}/${groupId}`
    const { data } = await supabase().storage.from(BUCKET).list(folder)
    const paths = (data ?? [])
      .map((file) => `${folder}/${file.name}`)
      .filter((path) => path !== keep)
    if (paths.length) await supabase().storage.from(BUCKET).remove(paths)
  } catch {
    // The upload says whether there is room.
  }
}

/**
 * Saves the owner's changes: the name and description first, then a new photo (uploaded, then
 * set; deleted again if it can't be set) or none. The rider's own photo it replaces goes. Answers
 * the photo the group now shows.
 */
export async function saveGroupDetails(
  riderId: string,
  group: { id: string; photoPath: string | null },
  fields: { name: string; description: string },
  photo: GroupPhotoChange,
): Promise<GroupResult<string | null>> {
  const edited = await editGroup(group.id, fields.name, fields.description)
  if (!edited.ok) return edited
  if (photo.kind === 'keep') return { ok: true, value: group.photoPath }

  const mine = (path: string | null) => path !== null && path.startsWith(`${riderId}/`)
  let path: string | null = null
  if (photo.kind === 'new') {
    await tidyFolder(riderId, group.id, mine(group.photoPath) ? group.photoPath : null)
    path = groupPhotoPathFor(riderId, group.id, photo.image)
    try {
      const { error } = await supabase().storage.from(BUCKET).upload(path, photo.image.blob, {
        contentType: photo.image.blob.type,
        cacheControl: '31536000',
        upsert: false,
      })
      if (error) return { ok: false, error: isNetworkError(error) ? 'network' : 'photoRefused' }
    } catch (error) {
      return { ok: false, error: isNetworkError(error) ? 'network' : 'photoRefused' }
    }
    remember(path, photo.image.blob)
  }
  const set = await setGroupPhoto(group.id, path)
  if (!set.ok) {
    if (path) await tidyFolder(riderId, group.id, mine(group.photoPath) ? group.photoPath : null)
    return set
  }
  if (mine(group.photoPath) && group.photoPath !== path) {
    try {
      await supabase()
        .storage.from(BUCKET)
        .remove([group.photoPath as string])
    } catch {
      // Best effort, as above.
    }
  }
  return { ok: true, value: path }
}

// Photos load with the rider's session; a name always means the same photo, so each loads once.
const urls = new Map<string, Promise<string | null>>()

function remember(path: string, blob: Blob) {
  urls.set(path, Promise.resolve(URL.createObjectURL(blob)))
}

/** An address an <img> can show for a group's photo, or null if it can't be loaded. */
export function groupPhotoUrl(path: string): Promise<string | null> {
  let url = urls.get(path)
  if (!url) {
    url = supabase()
      .storage.from(BUCKET)
      .download(path)
      .then(
        ({ data }) => (data ? URL.createObjectURL(data) : null),
        () => null,
      )
    urls.set(path, url)
    void url.then((loaded) => {
      if (!loaded) urls.delete(path)
    })
  }
  return url
}
