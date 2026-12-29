import { smallCoverPath, coverFiles } from '../kept/covers'
import { supabase } from '../supabase'
import { call, type KinApiResult } from './kin'

/** A picture made on the phone (no metadata), for the public bucket partner-media. */
export interface NewPicture {
  blob: Blob
  extension: string
  /** For half the screen's width; a logo has none. */
  small?: { blob: Blob; extension: string } | null
}

const storage = () => supabase().storage.from('partner-media')

/**
 * Uploads a picture as <folder>/<milliseconds>.<extension>, and its small copy one millisecond
 * later (smallCoverPath): the name the storage rules allow, with no column of its own. Without the
 * small copy the app shows the large one, so that one may fail. Answers the large one's path.
 */
export async function uploadPicture(
  folder: string,
  image: NewPicture,
): Promise<KinApiResult<string>> {
  const path = `${folder}/${Date.now()}.${image.extension}`
  const put = (name: string, blob: Blob) =>
    call(() =>
      storage().upload(name, blob, {
        contentType: blob.type,
        cacheControl: '31536000',
        upsert: false,
      }),
    )
  const uploaded = await put(path, image.blob)
  if (!uploaded.ok) return uploaded
  const small = smallCoverPath(path)
  if (small && image.small && image.small.extension === image.extension) {
    await put(small, image.small.blob)
  }
  return { ok: true, value: path }
}

/** Deletes pictures with their small copies. */
export async function removePictures(...paths: (string | null)[]): Promise<void> {
  const files = coverFiles(...paths)
  if (files.length) await call(() => storage().remove(files))
}
