import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { beforeEach, describe, expect, it } from 'vitest'
import { routes } from '../app/router'
import { setGuest } from '../features/auth/guest'
import { hasSeenIntro } from '../features/onboarding/introSeen'
import { setLanguage } from '../i18n'

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(<RouterProvider router={router} />)
  return router
}

const titled = (name: string | RegExp) => screen.findByRole('heading', { level: 1, name })
const button = (name: string) => screen.getByRole('button', { name })
const dot = (n: number) => button(`Step ${n} of 3`)
const finger = { pointerId: 1, pointerType: 'touch', isPrimary: true, clientY: 400 }

/** A finger swipe across the intro: negative dx to the left. */
function swipe(dx: number) {
  const intro = document.querySelector('.intro')!
  fireEvent.pointerDown(intro, { ...finger, clientX: 200 })
  fireEvent.pointerUp(intro, { ...finger, clientX: 200 + dx })
}

describe('Intro (first launch)', () => {
  beforeEach(() => {
    // A first launch: not a guest yet (tests otherwise start as a returning guest).
    setGuest(false)
  })

  it('shows three slides, then Get started opens Sign in and marks the intro seen', async () => {
    const router = renderAt('/')
    await titled('Ride together')
    // The title is set in an effect, which can run a moment after the heading appears.
    await waitFor(() => expect(document.title).toBe('Welcome · RoadKin'))
    expect(dot(1)).toHaveAttribute('aria-current', 'step')

    fireEvent.click(button('Next'))
    await titled('Turn rides into quests')
    expect(dot(2)).toHaveAttribute('aria-current', 'step')
    expect(dot(1)).not.toHaveAttribute('aria-current')

    fireEvent.click(button('Next'))
    await titled('Never ride alone')
    expect(screen.getByText(/Hold SOS for 2 seconds to reach Call 112 fast/)).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Skip' })).toBeNull()
    expect(hasSeenIntro()).toBe(false)

    fireEvent.click(button('Get started'))
    await titled(/Find your road/)
    expect(router.state.location.pathname).toBe('/sign-in')
    // Sign in replaced the intro: Back can't return to it.
    expect(router.state.historyAction).toBe('REPLACE')
    expect(hasSeenIntro()).toBe(true)
  })

  it('Skip opens Sign in and marks the intro seen', async () => {
    renderAt('/')
    await titled('Ride together')
    fireEvent.click(button('Skip'))
    await titled(/Find your road/)
    expect(hasSeenIntro()).toBe(true)
  })

  it('has no SOS pill and no tab bar: the rider is not in the app yet', async () => {
    renderAt('/welcome')
    await titled('Ride together')
    expect(screen.queryByRole('button', { name: 'SOS, get help', hidden: true })).toBeNull()
    // The tab bar slides away and is inert (hidden from screen readers and the keyboard).
    const tabBar = screen.getByRole('navigation', { name: 'Main', hidden: true })
    expect(tabBar).toHaveAttribute('inert')
    expect(tabBar).toHaveClass('is-hidden')
  })

  it('Next keeps keyboard focus to the end, and each new slide is announced', async () => {
    renderAt('/welcome')
    const heading = await titled('Ride together')
    expect(heading.closest('[aria-live="polite"]')).not.toBeNull()

    const next = button('Next')
    next.focus()
    fireEvent.click(next)
    await titled('Turn rides into quests')
    fireEvent.click(next)
    await titled('Never ride alone')
    expect(next).toHaveFocus()
    expect(next).toHaveTextContent('Get started')
  })

  it('the dots go straight to any slide', async () => {
    renderAt('/welcome')
    await titled('Ride together')
    fireEvent.click(dot(3))
    await titled('Never ride alone')
    expect(dot(3)).toHaveAttribute('aria-current', 'step')
    fireEvent.click(dot(1))
    await titled('Ride together')
  })

  it('a finger swipe changes the slide, and stops at either end', async () => {
    renderAt('/welcome')
    await titled('Ride together')
    swipe(80)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Ride together')

    swipe(-80)
    await titled('Turn rides into quests')
    swipe(-80)
    await titled('Never ride alone')
    swipe(-80)
    // Still the last slide: a swipe never finishes the intro.
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Never ride alone')
    expect(hasSeenIntro()).toBe(false)

    swipe(80)
    await titled('Turn rides into quests')
  })

  it('is in Latvian when the rider switches language', async () => {
    renderAt('/welcome')
    await titled('Ride together')
    fireEvent.click(button('LV Latviešu'))
    await titled('Brauc kopā')
    fireEvent.click(button('3. solis no 3'))
    await titled('Brauc sagatavojies')
    expect(button('Sākt')).toBeVisible()
  })

  it('a guest who opens it directly goes on to Home', async () => {
    setGuest(true)
    renderAt('/welcome')
    await titled('Ride together')
    fireEvent.click(button('Skip'))
    await titled('Home')
    await waitFor(() => expect(hasSeenIntro()).toBe(true))
  })
})

describe('Intro in Latvian from the start', () => {
  it('reads in Latvian', async () => {
    setGuest(false)
    await setLanguage('lv')
    renderAt('/')
    await titled('Brauc kopā')
    expect(button('Tālāk')).toBeVisible()
    expect(button('Izlaist')).toBeVisible()
  })
})
