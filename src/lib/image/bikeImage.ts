import { photoFileError, type AvatarImage, type PhotoErrorKey } from './avatarImage'

/**
 * Bike photos are made in the app before they are uploaded, like profile photos
 * (docs/ARCHITECTURE.md §6, Profile): turned the right way up, scaled to at most 1600 px on the
 * long side (never cropped, never enlarged) and saved again as WebP, or JPEG where the browser
 * can't make WebP. Saving again keeps only the pixels: EXIF, GPS position and camera details
 * never leave the phone. The bike-photos bucket refuses anything over 1 MB.
 */

/** The longest side of a bike photo, in pixels. */
export const BIKE_PHOTO_MAX_SIDE = 1600
/** The bike-photos bucket's limit. */
export const BIKE_PHOTO_MAX_BYTES = 1024 * 1024

/** A bike photo ready to upload, with its size in pixels (stored with it, F7). */
export type BikeImage = AvatarImage & { width: number; height: number }

export type BikePhotoResult = { ok: true; image: BikeImage } | { ok: false; error: PhotoErrorKey }

/** The size a width × height photo ends up: the long side at most `maxSide`, the shape kept. */
export function fitSize(width: number, height: number, maxSide = BIKE_PHOTO_MAX_SIDE) {
  const scale = Math.min(1, maxSide / Math.max(width, height))
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  }
}

/** Turns a chosen photo into a bike photo: at most 1600 px on the long side, no metadata. */
export function makeBikePhoto(file: Blob): Promise<BikePhotoResult> {
  return fromPhoto(file, async (img, from) => {
    const canvas = drawScaled(img, from, fitSize(from.width, from.height))
    const image = canvas ? await encodeUnder(canvas, BIKE_PHOTO_MAX_BYTES) : null
    return image && canvas ? { ...image, width: canvas.width, height: canvas.height } : null
  })
}

/** Reads a chosen photo the right way up and makes a picture of it; null: it couldn't. */
export async function fromPhoto<T>(
  file: Blob,
  make: (img: HTMLImageElement, from: { width: number; height: number }) => Promise<T | null>,
): Promise<{ ok: true; image: T } | { ok: false; error: PhotoErrorKey }> {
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
    const image = await make(img, from)
    return image ? { ok: true, image } : { ok: false, error: 'photoUnreadable' }
  } finally {
    URL.revokeObjectURL(url)
  }
}

/**
 * Draws a picture (`from` its size) at its new size, halving in steps first (one big jump looks
 * grainy). Also used for chat photos and their previews (chatImage.ts).
 */
export function drawScaled(
  picture: CanvasImageSource,
  from: { width: number; height: number },
  size: { width: number; height: number },
): HTMLCanvasElement | null {
  let source: CanvasImageSource = picture
  let width = from.width
  let height = from.height
  let canvas: HTMLCanvasElement
  do {
    const half = width / 2 >= size.width
    const nextWidth = half ? Math.round(width / 2) : size.width
    const nextHeight = half ? Math.round(height / 2) : size.height
    canvas = document.createElement('canvas')
    canvas.width = nextWidth
    canvas.height = nextHeight
    const context = canvas.getContext('2d')
    if (!context) return null
    context.imageSmoothingEnabled = true
    context.imageSmoothingQuality = 'high'
    context.drawImage(source, 0, 0, width, height, 0, 0, nextWidth, nextHeight)
    source = canvas
    width = nextWidth
    height = nextHeight
  } while (width > size.width)
  return canvas
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality))
}

/** WebP, or JPEG where the browser makes something else when asked for WebP; under `maxBytes`. */
export async function encodeUnder(
  canvas: HTMLCanvasElement,
  maxBytes: number,
): Promise<AvatarImage | null> {
  for (const quality of [0.82, 0.7, 0.55]) {
    const webp = await toBlob(canvas, 'image/webp', quality)
    const blob = webp?.type === 'image/webp' ? webp : await toBlob(canvas, 'image/jpeg', quality)
    if (!blob || blob.size > maxBytes) continue
    if (blob.type === 'image/webp') return { blob, extension: 'webp' }
    if (blob.type === 'image/jpeg') return { blob, extension: 'jpg' }
  }
  return null
}
