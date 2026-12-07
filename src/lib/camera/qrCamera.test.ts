import { afterEach, describe, expect, it, vi } from 'vitest'
import { closeCamera, middleSquare, openCamera } from './qrCamera'

function withCamera(getUserMedia: unknown) {
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('the camera', () => {
  it('is the back one, without sound', async () => {
    const stream = {} as MediaStream
    const getUserMedia = vi.fn(async () => stream)
    withCamera(getUserMedia)
    expect(await openCamera()).toEqual({ ok: true, stream })
    expect(getUserMedia).toHaveBeenCalledWith({
      audio: false,
      video: expect.objectContaining({ facingMode: { ideal: 'environment' } }),
    })
  })

  it.each([
    ['NotAllowedError', 'denied'],
    ['SecurityError', 'denied'],
    ['NotFoundError', 'missing'],
    ['OverconstrainedError', 'missing'],
    ['NotReadableError', 'failed'],
    ['AbortError', 'failed'],
  ])('says why it did not open: %s is "%s"', async (name, error) => {
    withCamera(async () => {
      throw new DOMException('no', name)
    })
    expect(await openCamera()).toEqual({ ok: false, error })
  })

  it('is missing on a phone or an address without one', async () => {
    vi.stubGlobal('navigator', {})
    expect(await openCamera()).toEqual({ ok: false, error: 'missing' })
  })

  it('is turned off with every track', () => {
    const tracks = [{ stop: vi.fn() }, { stop: vi.fn() }]
    closeCamera({ getTracks: () => tracks } as unknown as MediaStream)
    for (const track of tracks) expect(track.stop).toHaveBeenCalledOnce()
  })

  it('reads the middle square, the part the rider sees, at no more than 640 pixels', () => {
    expect(middleSquare(1280, 720)).toEqual({ x: 280, y: 0, side: 720, readAt: 640 })
    expect(middleSquare(480, 640)).toEqual({ x: 0, y: 80, side: 480, readAt: 480 })
  })
})
