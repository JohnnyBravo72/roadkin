import { fireEvent, render, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { BikePhoto } from '../../lib/api/garage'

const cache = vi.hoisted(() => ({ homePhoto: vi.fn(), homePhotoNow: vi.fn() }))
vi.mock('./homeGarageCache', () => cache)
const garage = vi.hoisted(() => ({ saveBikePhotoSize: vi.fn() }))
vi.mock('../../lib/api/garage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/api/garage')>()),
  ...garage,
}))

const { HomeBikePhoto } = await import('./HomeBikePhoto')

const photo = (extra: Partial<BikePhoto> = {}): BikePhoto => ({
  id: 'p1',
  path: 'u1/b1/1765000000000.webp',
  position: 0,
  width: 900,
  height: 1200,
  ...extra,
})

const box = (container: HTMLElement) => container.querySelector<HTMLElement>('.home-photo')!
/** The box's aspect ratio as a number (jsdom writes it "0.75 / 1"); null without one. */
const ratioOf = (container: HTMLElement) => {
  const value = box(container).style.aspectRatio
  if (!value) return null
  const [width, height = '1'] = value.split('/')
  return Number(width) / Number(height)
}
/** The photo, once it is there. */
const photoImg = (container: HTMLElement) =>
  waitFor(() => {
    const found = container.querySelector<HTMLImageElement>('.home-photo__img')
    expect(found).not.toBeNull()
    return found!
  })

/** An <img> that has loaded at this size (jsdom loads nothing itself). */
function loaded(img: HTMLImageElement, width: number, height: number) {
  Object.defineProperty(img, 'naturalWidth', { value: width })
  Object.defineProperty(img, 'naturalHeight', { value: height })
  fireEvent.load(img)
}

beforeEach(() => {
  cache.homePhoto.mockReset().mockReturnValue(new Promise(() => {}))
  cache.homePhotoNow.mockReset().mockReturnValue(null)
  garage.saveBikePhotoSize.mockReset().mockResolvedValue(undefined)
})

describe("Home's bike photo there at once (F7)", () => {
  it("has the photo's shape from its first frame, on the card's background while it loads", () => {
    const { container } = render(<HomeBikePhoto bike={{ type: 'adventure', photos: [photo()] }} />)
    expect(ratioOf(container)).toBeCloseTo(900 / 1200)
    expect(container.querySelector('img')).toBeNull()
    // The background, not the bike type's icon, while a photo is on its way.
    expect(container.querySelector('svg')).toBeNull()
  })

  it('shows a photo the phone has at once, without a fade', () => {
    cache.homePhotoNow.mockReturnValue({ url: 'blob:kept', fresh: false })
    const { container } = render(<HomeBikePhoto bike={{ type: 'adventure', photos: [photo()] }} />)
    expect(container.querySelector('.home-photo__img')).toHaveAttribute('src', 'blob:kept')
    expect(box(container)).not.toHaveClass('is-fresh')
  })

  it('fades in a photo downloaded now, once it has loaded', async () => {
    cache.homePhoto.mockResolvedValue({ url: 'blob:new', fresh: true })
    const { container } = render(<HomeBikePhoto bike={{ type: 'adventure', photos: [photo()] }} />)
    const img = await photoImg(container)

    expect(box(container)).toHaveClass('is-fresh')
    expect(box(container)).not.toHaveClass('is-shown')
    loaded(img, 900, 1200)
    expect(box(container)).toHaveClass('is-shown')
    // Its size is stored already: nothing to save.
    expect(garage.saveBikePhotoSize).not.toHaveBeenCalled()
  })

  it('measures a photo uploaded before sizes were stored, and saves its size once', async () => {
    cache.homePhoto.mockResolvedValue({ url: 'blob:old', fresh: false })
    const old = photo({ id: 'p-old', width: null, height: null })
    const { container } = render(<HomeBikePhoto bike={{ type: 'adventure', photos: [old] }} />)
    expect(ratioOf(container)).toBeNull()
    const img = await photoImg(container)
    loaded(img, 1600, 900)
    expect(ratioOf(container)).toBeCloseTo(1600 / 900)
    expect(garage.saveBikePhotoSize).toHaveBeenCalledWith('p-old', 1600, 900)
    fireEvent.load(img)
    expect(garage.saveBikePhotoSize).toHaveBeenCalledTimes(1)
  })

  it("without a photo shows the bike type's icon", () => {
    const { container } = render(<HomeBikePhoto bike={{ type: 'adventure', photos: [] }} />)
    expect(container.querySelector('svg')).not.toBeNull()
    expect(cache.homePhoto).not.toHaveBeenCalled()
  })
})
