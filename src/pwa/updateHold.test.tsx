import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { holdUpdatePrompt } from './updateHold'

// A new version has downloaded: the stand-in register hook says so.
vi.mock('virtual:pwa-register/react', async () => {
  const { useState } = await import('react')
  return {
    useRegisterSW: () => ({
      needRefresh: useState(true),
      offlineReady: useState(false),
      updateServiceWorker: async () => {},
    }),
  }
})

const { PwaUpdatePrompt } = await import('./PwaUpdatePrompt')

const releases: Array<() => void> = []
afterEach(() => releases.splice(0).forEach((release) => release()))

const card = () => screen.queryByRole('region', { name: 'App update' })

describe('the "new version" card during a ride', () => {
  it('shows when a new version is ready and nothing holds it back', () => {
    render(<PwaUpdatePrompt />)
    expect(card()).not.toBeNull()
  })

  it('waits while anything holds it back, and shows once the last hold ends', () => {
    render(<PwaUpdatePrompt />)
    let first = () => {}
    let second = () => {}
    act(() => {
      first = holdUpdatePrompt()
      second = holdUpdatePrompt()
    })
    releases.push(first, second)
    expect(card()).toBeNull()

    act(() => first())
    expect(card()).toBeNull()
    act(() => second())
    expect(card()).not.toBeNull()
  })

  it('releases a hold only once', () => {
    render(<PwaUpdatePrompt />)
    let hold = () => {}
    let other = () => {}
    act(() => {
      hold = holdUpdatePrompt()
      other = holdUpdatePrompt()
    })
    releases.push(other)
    act(() => {
      hold()
      hold()
    })
    // The second release of the same hold doesn't release the other one.
    expect(card()).toBeNull()
  })
})
