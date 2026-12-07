import { decodeQR } from 'qr/decode.js'

/**
 * Reads the QR in a picture, on the phone, or null without one. Its own file, imported only once
 * the camera is open (qrCamera.ts) and kept out of the offline shell (src/pwa/pwaOptions.ts), so
 * riders who never scan don't download it.
 */
export function readQr(image: ImageData): string | null {
  try {
    return decodeQR(image)
  } catch {
    return null // no (readable) QR in the picture
  }
}
