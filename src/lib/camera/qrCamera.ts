/**
 * The camera for scanning a QR (M3.3b). Its picture never leaves the phone and is never stored:
 * each frame is drawn to a canvas in memory, read and overwritten by the next.
 */

/** The back camera, or the front one. */
export type CameraFacing = 'environment' | 'user'

/** Why the camera can't be used: not allowed, none there, or it didn't start (e.g. in use). */
export type CameraErrorKey = 'denied' | 'missing' | 'failed'

export type CameraResult = { ok: true; stream: MediaStream } | { ok: false; error: CameraErrorKey }

const ERRORS: Record<string, CameraErrorKey> = {
  NotAllowedError: 'denied',
  SecurityError: 'denied',
  NotFoundError: 'missing',
  OverconstrainedError: 'missing',
}

/**
 * Opens the back camera (or the front one if asked, or the only one), without sound. The phone asks the rider first. A QR
 * needs little; a check-in photo (M10) asks for more.
 */
export async function openCamera(
  ideal: { width: number; height: number } = { width: 1280, height: 720 },
  facing: CameraFacing = 'environment',
): Promise<CameraResult> {
  // Missing on old phones and on addresses that aren't https.
  const devices = navigator.mediaDevices as MediaDevices | undefined
  if (typeof devices?.getUserMedia !== 'function') return { ok: false, error: 'missing' }
  try {
    const stream = await devices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: facing },
        width: { ideal: ideal.width },
        height: { ideal: ideal.height },
      },
    })
    return { ok: true, stream }
  } catch (error) {
    const name = String((error as { name?: unknown } | null)?.name)
    return { ok: false, error: ERRORS[name] ?? 'failed' }
  }
}

/** Whether the phone has a camera to switch to. Known only once the rider has allowed the camera. */
export async function hasOtherCamera(): Promise<boolean> {
  try {
    const devices = await navigator.mediaDevices.enumerateDevices()
    return devices.filter((device) => device.kind === 'videoinput').length > 1
  } catch {
    return false
  }
}

/** Which way the running camera looks: what the phone says, else what was asked for. */
export function facingOf(stream: MediaStream, asked: CameraFacing): CameraFacing {
  const says = stream.getVideoTracks()[0]?.getSettings().facingMode
  return says === 'user' || says === 'environment' ? says : asked
}

export function closeCamera(stream: MediaStream): void {
  for (const track of stream.getTracks()) track.stop()
}

/** The most pixels a side of a frame is read at: enough for a QR, quick on a phone. */
const MAX_SIDE = 640

/** Where the middle square of a picture starts, how big it is, and the size to read it at. */
export function middleSquare(width: number, height: number) {
  const side = Math.min(width, height)
  return {
    x: Math.floor((width - side) / 2),
    y: Math.floor((height - side) / 2),
    side,
    readAt: Math.min(side, MAX_SIDE),
  }
}

/** Reads the QR in what a video shows right now, or null. */
export type FrameReader = (video: HTMLVideoElement) => string | null

/** Loads the part that reads QR codes. Rejects when it can't be loaded. */
export async function loadFrameReader(): Promise<FrameReader> {
  const { readQr } = await import('./qrDecoder')
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('No canvas to read the camera with.')

  return (video) => {
    if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || video.videoWidth === 0) return null
    // Only the middle square, which is what the rider sees (object-fit: cover in a square).
    const { x, y, side, readAt } = middleSquare(video.videoWidth, video.videoHeight)
    if (canvas.width !== readAt) canvas.width = canvas.height = readAt
    context.drawImage(video, x, y, side, side, 0, 0, readAt, readAt)
    return readQr(context.getImageData(0, 0, readAt, readAt))
  }
}
