import { describe, expect, it } from 'vitest'
import { fitSize, makeBikePhoto } from './bikeImage'

describe('bike photos', () => {
  it('scale the long side to 1600 px and keep the shape', () => {
    expect(fitSize(4032, 3024)).toEqual({ width: 1600, height: 1200 })
    expect(fitSize(3024, 4032)).toEqual({ width: 1200, height: 1600 })
  })

  it('are never enlarged', () => {
    expect(fitSize(1200, 800)).toEqual({ width: 1200, height: 800 })
  })

  it("scale to another long side, for a chat photo's 480 px preview", () => {
    expect(fitSize(1600, 1200, 480)).toEqual({ width: 480, height: 360 })
    expect(fitSize(1200, 1600, 480)).toEqual({ width: 360, height: 480 })
    expect(fitSize(300, 200, 480)).toEqual({ width: 300, height: 200 })
  })

  it('refuse a file that is not a photo, or too big, before opening it', async () => {
    expect(await makeBikePhoto(new Blob(['x'], { type: 'application/pdf' }))).toEqual({
      ok: false,
      error: 'photoType',
    })
    const huge = { type: 'image/jpeg', size: 21 * 1024 * 1024 } as Blob
    expect(await makeBikePhoto(huge)).toEqual({ ok: false, error: 'photoTooLarge' })
  })
})
