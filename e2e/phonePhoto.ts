import { expect, type Page } from '@playwright/test'

/** Test photos shaped like a phone's: EXIF with an orientation, a GPS position and a camera name. */

/** Big-endian TIFF/EXIF writer: just enough for IFD entries and their data. */
function exifSegment(): Buffer {
  const make = Buffer.from('RoadKinTestCam\0', 'latin1')
  const tiff = Buffer.alloc(168)
  tiff.write('MM', 0, 'latin1')
  tiff.writeUInt16BE(42, 2)
  tiff.writeUInt32BE(8, 4)
  const entry = (at: number, tag: number, type: number, count: number, value: number) => {
    tiff.writeUInt16BE(tag, at)
    tiff.writeUInt16BE(type, at + 2)
    tiff.writeUInt32BE(count, at + 4)
    if (type === 3) tiff.writeUInt16BE(value, at + 8)
    else tiff.writeUInt32BE(value, at + 8)
  }
  // IFD0 at 8: camera make, Orientation 6 (turn 90° clockwise to view), pointer to GPS.
  tiff.writeUInt16BE(3, 8)
  entry(10, 0x010f, 2, make.length, 104)
  entry(22, 0x0112, 3, 1, 6)
  entry(34, 0x8825, 4, 1, 50)
  // GPS IFD at 50: 56°57'12.34" N, 24°6'56.78" E (Rīga).
  tiff.writeUInt16BE(4, 50)
  entry(52, 0x0001, 2, 2, 0)
  tiff.write('N', 60, 'latin1')
  entry(64, 0x0002, 5, 3, 120)
  entry(76, 0x0003, 2, 2, 0)
  tiff.write('E', 84, 'latin1')
  entry(88, 0x0004, 5, 3, 144)
  make.copy(tiff, 104)
  ;[56, 1, 57, 1, 1234, 100, 24, 1, 6, 1, 5678, 100].forEach((n, i) =>
    tiff.writeUInt32BE(n, 120 + i * 4),
  )
  const header = Buffer.from([0xff, 0xe1, 0, 0, ...Buffer.from('Exif\0\0', 'latin1')])
  header.writeUInt16BE(2 + 6 + tiff.length, 2)
  return Buffer.concat([header, tiff])
}

/**
 * A 1600 × 1200 phone-style JPEG, left half red and right half blue as stored, with EXIF
 * saying "turn 90° clockwise" plus a GPS position and a camera name. Shown the right way up it
 * is portrait: red on top, blue below.
 */
export async function phonePhoto(page: Page): Promise<Buffer> {
  const dataUrl = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 1600
    canvas.height = 1200
    const context = canvas.getContext('2d')!
    context.fillStyle = 'rgb(220, 30, 30)'
    context.fillRect(0, 0, 800, 1200)
    context.fillStyle = 'rgb(30, 60, 220)'
    context.fillRect(800, 0, 800, 1200)
    return canvas.toDataURL('image/jpeg', 0.92)
  })
  const jpeg = Buffer.from(dataUrl.split(',')[1], 'base64')
  // EXIF goes right after the start-of-image marker.
  return Buffer.concat([jpeg.subarray(0, 2), exifSegment(), jpeg.subarray(2)])
}

/**
 * A photo as the app stores it (already re-encoded, no EXIF), `width` × `height`: dark ground with
 * a light band across the middle. Made by the browser, so the page must not have navigated yet.
 */
export async function storedPhoto(page: Page, width: number, height: number): Promise<Buffer> {
  const dataUrl = await page.evaluate(
    ([w, h]) => {
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const context = canvas.getContext('2d')!
      context.fillStyle = 'rgb(40, 60, 40)'
      context.fillRect(0, 0, w, h)
      context.fillStyle = 'rgb(220, 200, 160)'
      context.fillRect(0, h * 0.4, w, h * 0.2)
      return canvas.toDataURL('image/jpeg', 0.85)
    },
    [width, height] as const,
  )
  return Buffer.from(dataUrl.split(',')[1], 'base64')
}

/** Size and two sample colours (upper and lower middle) of an image, decoded by the browser. */
export async function inspect(page: Page, bytes: Buffer, type: string) {
  return page.evaluate(
    async ({ base64, type }) => {
      const data = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
      const bitmap = await createImageBitmap(new Blob([data], { type }))
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
      const context = canvas.getContext('2d')!
      context.drawImage(bitmap, 0, 0)
      const colour = (x: number, y: number) => {
        const [r, g, b] = context.getImageData(x, y, 1, 1).data
        return r > 150 && b < 90 ? 'red' : b > 150 && r < 90 ? 'blue' : `rgb(${r},${g},${b})`
      }
      return {
        width: bitmap.width,
        height: bitmap.height,
        upper: colour(bitmap.width / 2, bitmap.height * 0.15),
        lower: colour(bitmap.width / 2, bitmap.height * 0.85),
      }
    },
    { base64: bytes.toString('base64'), type },
  )
}

/** No EXIF block (JPEG APP1 or WebP chunk), no GPS, no camera name. */
export function expectNoMetadata(bytes: Buffer) {
  expect(bytes.includes(Buffer.from('Exif\0\0', 'latin1')), 'EXIF block').toBe(false)
  expect(bytes.includes(Buffer.from('EXIF', 'latin1')), 'WebP EXIF chunk').toBe(false)
  expect(bytes.includes(Buffer.from('RoadKinTestCam', 'latin1')), 'camera name').toBe(false)
  expect(bytes.includes(Buffer.from('MM\0*', 'latin1')), 'TIFF header').toBe(false)
}
