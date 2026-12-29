import type { NewPicture } from '../api/pictures'
import { drawScaled, encodeUnder, fitSize, fromPhoto } from './bikeImage'

/**
 * Covers and partners' photos, made in the app before an admin's upload (project owner, 29 Dec
 * 2026): the picture for the whole width of a phone and a small copy for tiles, as WebP (or JPEG),
 * with no metadata. Compressed harder only when the first try is over the size.
 */
export const COVER_SIDE = 1280
export const COVER_BYTES = 300 * 1024
export const SMALL_COVER_SIDE = 640
export const SMALL_COVER_BYTES = 90 * 1024
/** The bucket's limit, for a picture that no compression brings under ours. */
const MOST_BYTES = 1024 * 1024

export function makeCover(file: Blob) {
  return fromPhoto<NewPicture>(file, async (img, from) => {
    const make = async (side: number, bytes: number) => {
      const canvas = drawScaled(img, from, fitSize(from.width, from.height, side))
      return canvas
        ? ((await encodeUnder(canvas, bytes)) ?? (await encodeUnder(canvas, MOST_BYTES)))
        : null
    }
    const large = await make(COVER_SIDE, COVER_BYTES)
    return large && { ...large, small: await make(SMALL_COVER_SIDE, SMALL_COVER_BYTES) }
  })
}
