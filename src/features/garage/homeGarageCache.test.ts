import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Bike } from '../../lib/api/garage'

// The Garage API: the test decides what a download gives; addresses are made up per file.
const garage = vi.hoisted(() => ({
  downloadBikePhoto: vi.fn(),
  shown: new Map<string, string>(),
}))
vi.mock('../../lib/api/garage', () => ({
  downloadBikePhoto: (path: string) => garage.downloadBikePhoto(path),
  loadedBikePhotoUrl: (path: string) => garage.shown.get(path) ?? null,
  photoUrlFromFile: (path: string) => {
    const url = garage.shown.get(path) ?? `blob:made/${path}`
    garage.shown.set(path, url)
    return url
  },
}))

const {
  forgetHomeGarage,
  HOME_GARAGE_STORAGE_KEY,
  HOME_PHOTO_CACHE,
  homePhoto,
  homePhotoNow,
  keepHomeGarage,
  readHomeGarage,
} = await import('./homeGarageCache')

/** Cache Storage as the browser has it, in memory. */
function fakeCaches() {
  const stores = new Map<string, Map<string, Blob>>()
  const open = (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map())
    const store = stores.get(name)!
    return {
      match: async (key: string) => {
        const blob = store.get(key)
        return blob ? new Response(blob) : undefined
      },
      put: async (key: string, response: Response) => {
        store.set(key, await response.blob())
      },
      keys: async () => [...store.keys()].map((url) => ({ url })),
      delete: async (request: { url: string } | string) =>
        store.delete(typeof request === 'string' ? request : request.url),
    }
  }
  vi.stubGlobal('caches', {
    open: async (name: string) => open(name),
    delete: async (name: string) => stores.delete(name),
  })
  return stores
}

const PATH = 'u1/b1/1765000000000.webp'
const NEW_PATH = 'u1/b1/1766000000000.webp'
const BIKE: Bike = {
  id: 'b1',
  manufacturer: 'Honda',
  model: 'Africa Twin',
  type: 'adventure',
  cc: 1084,
  isMain: true,
  createdAt: '2026-12-08T10:00:00Z',
  photos: [{ id: 'p1', path: PATH, position: 0, width: 1600, height: 900 }],
  odometerKm: 15600,
}

beforeEach(() => {
  localStorage.clear()
  garage.downloadBikePhoto.mockReset()
  garage.shown.clear()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("Home's Garage card kept on the phone", () => {
  it('is kept with the rider, and never shown to another account', () => {
    expect(readHomeGarage('u1')).toBeUndefined()
    const card = { bike: BIKE, service: { items: [], odometerCheck: false } }
    keepHomeGarage('u1', card)
    expect(readHomeGarage('u1')).toEqual({ value: card })
    expect(readHomeGarage('u2')).toBeUndefined()
    keepHomeGarage('u1', null)
    expect(readHomeGarage('u1')).toEqual({ value: null })
  })

  it('ignores anything it can not read', () => {
    localStorage.setItem(HOME_GARAGE_STORAGE_KEY, 'not json')
    expect(readHomeGarage('u1')).toBeUndefined()
    localStorage.setItem(HOME_GARAGE_STORAGE_KEY, JSON.stringify({ rider: 'u1', value: { x: 1 } }))
    expect(readHomeGarage('u1')).toBeUndefined()
  })

  it('downloads the photo once, keeps it on the phone, and shows the copy next time', async () => {
    const stores = fakeCaches()
    garage.downloadBikePhoto.mockResolvedValue(new Blob(['photo'], { type: 'image/webp' }))
    expect(homePhotoNow(PATH)).toBeNull()
    expect(await homePhoto(PATH)).toEqual({ url: `blob:made/${PATH}`, fresh: true })
    await vi.waitFor(() => expect(stores.get(HOME_PHOTO_CACHE)?.size).toBe(1))
    // Shown during this visit: at once, no fade.
    expect(homePhotoNow(PATH)).toEqual({ url: `blob:made/${PATH}`, fresh: false })

    // The next start: nothing in memory, the phone's copy, no download.
    garage.shown.clear()
    garage.downloadBikePhoto.mockClear()
    expect(await homePhoto(PATH)).toEqual({ url: `blob:made/${PATH}`, fresh: false })
    expect(garage.downloadBikePhoto).not.toHaveBeenCalled()
  })

  it('keeps only the current cover: a new photo replaces the old one', async () => {
    const stores = fakeCaches()
    garage.downloadBikePhoto.mockResolvedValue(new Blob(['photo'], { type: 'image/webp' }))
    await homePhoto(PATH)
    await vi.waitFor(() => expect(stores.get(HOME_PHOTO_CACHE)?.size).toBe(1))
    await homePhoto(NEW_PATH)
    await vi.waitFor(() =>
      expect([...stores.get(HOME_PHOTO_CACHE)!.keys()]).toEqual([
        expect.stringContaining(encodeURIComponent(NEW_PATH)),
      ]),
    )
  })

  it('offline with nothing kept: no photo, and the card keeps its background', async () => {
    fakeCaches()
    garage.downloadBikePhoto.mockResolvedValue(null)
    expect(await homePhoto(PATH)).toBeNull()
  })

  it('works without Cache Storage (an old browser): downloaded each start', async () => {
    garage.downloadBikePhoto.mockResolvedValue(new Blob(['photo'], { type: 'image/webp' }))
    expect(await homePhoto(PATH)).toEqual({ url: `blob:made/${PATH}`, fresh: true })
  })

  it('signing out removes the card and the photo', async () => {
    const stores = fakeCaches()
    keepHomeGarage('u1', { bike: BIKE, service: { items: [], odometerCheck: false } })
    garage.downloadBikePhoto.mockResolvedValue(new Blob(['photo'], { type: 'image/webp' }))
    await homePhoto(PATH)
    await vi.waitFor(() => expect(stores.get(HOME_PHOTO_CACHE)?.size).toBe(1))
    await forgetHomeGarage()
    expect(localStorage.getItem(HOME_GARAGE_STORAGE_KEY)).toBeNull()
    expect(stores.has(HOME_PHOTO_CACHE)).toBe(false)
  })
})
