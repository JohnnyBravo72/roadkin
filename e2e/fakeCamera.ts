import { expect, type Page } from '@playwright/test'
import { encodeQR } from 'qr'

/**
 * A phone camera for the Scan screen: what it "sees" is a canvas, so the app's own reader decodes
 * a real picture of a QR. With `cameras: 2` there is a front one too. Call mockCamera before the
 * page loads.
 */

interface FakeCamera {
  /** The QR in front of it, as rows of dark and light squares. */
  qr: boolean[][] | null
  /** What the browser refuses with, e.g. NotAllowedError; null lets the app in. */
  refuses: string | null
  /** What the app asked for, each time. */
  asked: MediaStreamConstraints[]
  tracks: MediaStreamTrack[]
}

type CameraWindow = Window & { fakeCamera: FakeCamera }

export async function mockCamera(page: Page, { cameras = 1 } = {}) {
  await page.addInitScript((cameras) => {
    const camera: FakeCamera = { qr: null, refuses: null, asked: [], tracks: [] }
    ;(window as unknown as CameraWindow).fakeCamera = camera
    if (!navigator.mediaDevices) return // about:blank

    navigator.mediaDevices.enumerateDevices = async () =>
      Array.from(
        { length: cameras },
        (_, i) => ({ kind: 'videoinput', deviceId: String(i), label: '', groupId: '' }) as never,
      )
    navigator.mediaDevices.getUserMedia = async (constraints = {}) => {
      camera.asked.push(constraints)
      if (camera.refuses) throw new DOMException('Refused by the test', camera.refuses)
      const canvas = document.createElement('canvas')
      canvas.width = 1280
      canvas.height = 720
      const context = canvas.getContext('2d')!
      const wanted = (constraints.video as { facingMode?: { ideal?: string } }).facingMode?.ideal
      const front = cameras > 1 && wanted === 'user'
      const draw = () => {
        // A grey table, and the QR on it as on a phone screen: off centre and a little turned.
        context.resetTransform()
        context.fillStyle = 'rgb(120 116 110)'
        context.fillRect(0, 0, canvas.width, canvas.height)
        if (front) {
          // What is on the left of the picture is red: a mirrored photo would have it on the right.
          context.fillStyle = 'rgb(220 20 20)'
          context.fillRect(0, 0, canvas.width / 2, canvas.height)
        }
        if (!camera.qr) return
        const module = 9
        const side = camera.qr.length * module
        context.translate(660, 350)
        context.rotate(0.12)
        context.translate(-side / 2, -side / 2)
        context.fillStyle = 'rgb(235 230 220)'
        context.fillRect(0, 0, side, side)
        context.fillStyle = 'rgb(25 22 20)'
        camera.qr.forEach((row, y) =>
          row.forEach((dark, x) => {
            if (dark) context.fillRect(x * module, y * module, module, module)
          }),
        )
      }
      draw()
      setInterval(draw, 60)
      const stream = canvas.captureStream(20)
      for (const track of stream.getVideoTracks()) {
        track.getSettings = () => ({ facingMode: front ? 'user' : 'environment' })
      }
      camera.tracks.push(...stream.getTracks())
      return stream
    }
  }, cameras)
}

/** Holds a QR with this text in front of the camera; null takes it away. */
export async function showQr(page: Page, text: string | null) {
  const qr = text === null ? null : encodeQR(text, 'raw', { ecc: 'medium', border: 4 })
  await page.evaluate((rows) => {
    ;(window as unknown as CameraWindow).fakeCamera.qr = rows
  }, qr)
}

/** The browser refuses the camera from now on (null: allows it again). */
export async function refuseCamera(page: Page, name: string | null) {
  await page.evaluate((error) => {
    ;(window as unknown as CameraWindow).fakeCamera.refuses = error
  }, name)
}

/** How many cameras are on right now. */
export function camerasOn(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      (window as unknown as CameraWindow).fakeCamera.tracks.filter((t) => t.readyState === 'live')
        .length,
  )
}

export function cameraRequests(page: Page): Promise<MediaStreamConstraints[]> {
  return page.evaluate(() => (window as unknown as CameraWindow).fakeCamera.asked)
}

/** Waits until the Scan screen is looking for a QR. */
export async function expectScanning(page: Page) {
  await expect(page.locator('.qr-view__frame')).toHaveClass(/is-on/)
}
