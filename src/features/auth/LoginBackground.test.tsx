import { fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LoginBackground } from './LoginBackground'

/** Stands in for the phone's motion setting. */
function reducedMotion(on: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: on && query.includes('reduce'),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  )
}

beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe("Sign in's background", () => {
  it('plays the clip muted, inline, looped and by itself, with its first frame as the poster', () => {
    reducedMotion(false)
    const { container } = render(<LoginBackground />)
    const video = container.querySelector('video')
    expect(video).not.toBeNull()
    expect(video?.muted).toBe(true)
    expect(video?.loop).toBe(true)
    expect(video?.autoplay).toBe(true)
    expect(video?.hasAttribute('playsinline')).toBe(true)
    expect(video?.getAttribute('src')).toBe('/media/login-bg.mp4')
    expect(video?.getAttribute('poster')).toBe('/media/login-bg-poster.jpg')
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalled()
    // Decoration: nothing for a screen reader.
    expect(container.firstElementChild?.getAttribute('aria-hidden')).toBe('true')
  })

  it('shows only the poster when the phone asks for less motion', () => {
    reducedMotion(true)
    const { container } = render(<LoginBackground />)
    expect(container.querySelector('video')).toBeNull()
    expect(container.querySelector('img')?.getAttribute('src')).toBe('/media/login-bg-poster.jpg')
  })

  it('shows only the poster when the phone saves data', () => {
    reducedMotion(false)
    vi.stubGlobal('navigator', { ...navigator, connection: { saveData: true } })
    const { container } = render(<LoginBackground />)
    expect(container.querySelector('video')).toBeNull()
    expect(container.querySelector('img')).not.toBeNull()
  })

  it("falls back to the poster when the clip can't load", () => {
    reducedMotion(false)
    const { container } = render(<LoginBackground />)
    fireEvent.error(container.querySelector('video') as HTMLVideoElement)
    expect(container.querySelector('video')).toBeNull()
    expect(container.querySelector('img')?.getAttribute('src')).toBe('/media/login-bg-poster.jpg')
  })
})
