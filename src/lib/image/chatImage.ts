import { photoFileError, type PhotoErrorKey } from './avatarImage'
import { BIKE_PHOTO_MAX_BYTES, drawScaled, encodeUnder, fitSize, type BikeImage } from './bikeImage'

/**
 * Chat photos (M9b task 4, D83) go through the bike photos' pipeline (docs/ARCHITECTURE.md §6):
 * turned the right way up, at most 1600 px on the long side, never cropped, and saved again as
 * WebP, or JPEG where the browser can't make WebP. Saving again keeps only the pixels: EXIF, GPS
 * position and camera details never leave the phone. Under 1 MB, the chat-photos bucket's limit.
 * The chat shows a preview, made from the photo, at most 480 px on the long side.
 */

/** The longest side of a chat photo's preview, in pixels. */
export const CHAT_PREVIEW_MAX_SIDE = 480
/** A preview is small: the chat loads one for every photo on screen. */
export const CHAT_PREVIEW_MAX_BYTES = 150 * 1024

export interface ChatPhotoImages {
  photo: BikeImage
  preview: BikeImage
}

export type ChatPhotoResult =
  { ok: true; images: ChatPhotoImages } | { ok: false; error: PhotoErrorKey }

/** Turns a chosen photo into a chat photo and its preview, with no metadata. */
export async function makeChatPhoto(file: Blob): Promise<ChatPhotoResult> {
  const fileError = photoFileError(file)
  if (fileError) return { ok: false, error: fileError }

  const url = URL.createObjectURL(file)
  try {
    // An <img> applies the EXIF orientation, so a phone photo comes out the right way up.
    const img = new Image()
    img.src = url
    try {
      await img.decode()
    } catch {
      return { ok: false, error: 'photoUnreadable' }
    }
    if (!img.naturalWidth || !img.naturalHeight) return { ok: false, error: 'photoUnreadable' }

    const from = { width: img.naturalWidth, height: img.naturalHeight }
    const canvas = drawScaled(img, from, fitSize(from.width, from.height))
    if (!canvas) return { ok: false, error: 'photoUnreadable' }
    const small = drawScaled(
      canvas,
      canvas,
      fitSize(canvas.width, canvas.height, CHAT_PREVIEW_MAX_SIDE),
    )
    const photo = await encodeUnder(canvas, BIKE_PHOTO_MAX_BYTES)
    const preview = small ? await encodeUnder(small, CHAT_PREVIEW_MAX_BYTES) : null
    if (!photo || !preview || !small) return { ok: false, error: 'photoUnreadable' }
    return {
      ok: true,
      images: {
        photo: { ...photo, width: canvas.width, height: canvas.height },
        preview: { ...preview, width: small.width, height: small.height },
      },
    }
  } finally {
    URL.revokeObjectURL(url)
  }
}
