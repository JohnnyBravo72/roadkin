import { drawScaled, encodeUnder, fitSize, type BikeImage } from './bikeImage'

/**
 * A check-in photo (M10 task 2) is taken from the app's own camera, never chosen from the gallery:
 * the picture the viewfinder shows when the rider taps, at most 1600 px on the long side, saved as
 * WebP, or JPEG where the browser can't make WebP. Drawn from the live video, so it carries no EXIF,
 * GPS or camera details. Under 1.5 MB, the checkin-photos bucket's limit.
 */

/** The checkin-photos bucket's limit. */
export const CHECKIN_PHOTO_MAX_BYTES = 1572864

/** What the camera shows right now, as a check-in photo; null when it shows nothing yet. */
export async function photoFromVideo(video: HTMLVideoElement): Promise<BikeImage | null> {
  const from = { width: video.videoWidth, height: video.videoHeight }
  if (!from.width || !from.height) return null
  const canvas = drawScaled(video, from, fitSize(from.width, from.height))
  const image = canvas ? await encodeUnder(canvas, CHECKIN_PHOTO_MAX_BYTES) : null
  return image && canvas ? { ...image, width: canvas.width, height: canvas.height } : null
}
