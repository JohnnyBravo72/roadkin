import { describe, expect, it } from 'vitest'
import { makeAvatar, photoFileError, PHOTO_MAX_BYTES, squareCrop } from './avatarImage'

// Resizing and re-encoding need a real browser: e2e/profile.spec.ts checks the photos the app
// uploads (512 × 512, WebP or JPEG, no EXIF or GPS).

describe('photoFileError', () => {
  it.each(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'IMAGE/JPEG'])(
    'accepts %s',
    (type) => {
      expect(photoFileError({ type, size: 3_000_000 })).toBeNull()
    },
  )

  it('lets the browser decide when the picker gives no type', () => {
    expect(photoFileError({ type: '', size: 3_000_000 })).toBeNull()
  })

  it.each(['image/gif', 'image/svg+xml', 'application/pdf', 'video/mp4'])('refuses %s', (type) => {
    expect(photoFileError({ type, size: 1000 })).toBe('photoType')
  })

  it('refuses photos over 20 MB', () => {
    expect(photoFileError({ type: 'image/jpeg', size: PHOTO_MAX_BYTES })).toBeNull()
    expect(photoFileError({ type: 'image/jpeg', size: PHOTO_MAX_BYTES + 1 })).toBe('photoTooLarge')
  })

  it('refuses before opening the photo', async () => {
    const svg = new Blob(['<svg/>'], { type: 'image/svg+xml' })
    expect(await makeAvatar(svg)).toEqual({ ok: false, error: 'photoType' })
  })
})

describe('squareCrop', () => {
  it('takes the centred square of a landscape photo and makes it 512 px', () => {
    expect(squareCrop(4032, 3024)).toEqual({ x: 504, y: 0, side: 3024, size: 512 })
  })

  it('and of a portrait photo', () => {
    expect(squareCrop(3024, 4032)).toEqual({ x: 0, y: 504, side: 3024, size: 512 })
  })

  it('never enlarges a small photo', () => {
    expect(squareCrop(300, 200)).toEqual({ x: 50, y: 0, side: 200, size: 200 })
  })
})
