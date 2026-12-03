/**
 * Profile photos are made in the app before they are uploaded (docs/ARCHITECTURE.md §6,
 * Profile): turned the right way up, centre-cropped to a square, made 512 × 512 and saved again
 * as WebP, or JPEG where the browser can't make WebP (Safari). Saving again keeps only the
 * pixels: EXIF, GPS position and camera details never leave the phone.
 * Storage refuses anything over 512 KB or other than WebP and JPEG (the avatars bucket).
 */

/** Width and height of a profile photo, in pixels. */
export const AVATAR_SIZE = 512
/** The avatars bucket's limit. */
export const AVATAR_MAX_BYTES = 512 * 1024
/** The largest photo a rider may choose (phone photos are 2 to 12 MB). */
export const PHOTO_MAX_BYTES = 20 * 1024 * 1024
/** What a rider may choose. HEIC works where the browser can open it (Safari). */
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']
/** For the file input's accept attribute. */
export const PHOTO_ACCEPT = PHOTO_TYPES.join(',')

/** Why a chosen photo can't be used (keys under profile.errors in the language files). */
export type PhotoErrorKey = 'photoType' | 'photoTooLarge' | 'photoUnreadable'

export interface AvatarImage {
  blob: Blob
  extension: 'webp' | 'jpg'
}

export type AvatarResult = { ok: true; image: AvatarImage } | { ok: false; error: PhotoErrorKey }

/** Checks done before the photo is opened. */
export function photoFileError(file: { type: string; size: number }): PhotoErrorKey | null {
  // Some pickers give no type: opening the photo decides then.
  if (file.type && !PHOTO_TYPES.includes(file.type.toLowerCase())) return 'photoType'
  if (file.size > PHOTO_MAX_BYTES) return 'photoTooLarge'
  return null
}

/** The centred square of a width × height photo, and the size it ends up (never enlarged). */
export function squareCrop(width: number, height: number) {
  const side = Math.min(width, height)
  return {
    x: Math.floor((width - side) / 2),
    y: Math.floor((height - side) / 2),
    side,
    size: Math.min(side, AVATAR_SIZE),
  }
}

/** Turns a chosen photo into a profile photo: square, at most 512 × 512, no metadata. */
export async function makeAvatar(file: Blob): Promise<AvatarResult> {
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

    const canvas = drawSquare(img, squareCrop(img.naturalWidth, img.naturalHeight))
    const image = canvas ? await encode(canvas) : null
    return image ? { ok: true, image } : { ok: false, error: 'photoUnreadable' }
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Draws the square, halving in steps first: one big jump down looks grainy in some browsers. */
function drawSquare(
  img: HTMLImageElement,
  crop: ReturnType<typeof squareCrop>,
): HTMLCanvasElement | null {
  let source: CanvasImageSource = img
  let box = { x: crop.x, y: crop.y, side: crop.side }
  let canvas: HTMLCanvasElement
  do {
    const next = box.side / 2 >= crop.size ? Math.round(box.side / 2) : crop.size
    canvas = document.createElement('canvas')
    canvas.width = next
    canvas.height = next
    const context = canvas.getContext('2d')
    if (!context) return null
    context.imageSmoothingEnabled = true
    context.imageSmoothingQuality = 'high'
    context.drawImage(source, box.x, box.y, box.side, box.side, 0, 0, next, next)
    source = canvas
    box = { x: 0, y: 0, side: next }
  } while (box.side > crop.size)
  return canvas
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality))
}

/** WebP, or JPEG where the browser makes something else when asked for WebP. */
async function encode(canvas: HTMLCanvasElement): Promise<AvatarImage | null> {
  for (const quality of [0.85, 0.7]) {
    const webp = await toBlob(canvas, 'image/webp', quality)
    const blob = webp?.type === 'image/webp' ? webp : await toBlob(canvas, 'image/jpeg', quality)
    if (!blob || blob.size > AVATAR_MAX_BYTES) continue
    if (blob.type === 'image/webp') return { blob, extension: 'webp' }
    if (blob.type === 'image/jpeg') return { blob, extension: 'jpg' }
  }
  return null
}
