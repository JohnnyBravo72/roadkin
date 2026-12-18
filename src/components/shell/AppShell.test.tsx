import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { startTransition } from 'react'
import { createMemoryRouter, type InitialEntry } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { trackNavDirection } from '../../app/navDirection'
import { routes } from '../../app/router'
import { sheetIdOf } from '../sheet/sheetHistory'

let untrack: (() => void) | undefined

function renderAt(entries: InitialEntry[], initialIndex = entries.length - 1) {
  const router = createMemoryRouter(routes, { initialEntries: entries, initialIndex })
  // Memory routers have no history index: pops count as back, pushes as forward.
  untrack = trackNavDirection(router, () => null)
  render(<RouterProvider router={router} />)
  return router
}

/** The sheet dialog, once it has actually opened (its history entry is in place). */
async function openDialog(name: string) {
  const dialog = screen.getByRole('dialog', { name, hidden: true })
  await waitFor(() => expect(dialog).toHaveClass('is-open'))
  return dialog
}

/** The end of the sheet's slide (jsdom runs no CSS transitions). */
function endSlide(dialog: HTMLElement) {
  const event = new Event('transitionend', { bubbles: true })
  Object.defineProperty(event, 'propertyName', { value: 'transform' })
  fireEvent(dialog, event)
}

const screenFrame = () => document.querySelector('.screen')
const nav = () => screen.getByRole('navigation', { name: 'Main', hidden: true })
const tab = (name: string) => within(nav()).getByRole('link', { name, hidden: true })
const sos = () => screen.getByRole('button', { name: 'SOS, get help', hidden: true })
const h1 = (name: string) => screen.findByRole('heading', { level: 1, name })

/**
 * Opens the SOS sheet the keyboard way: activating SOS without a press asks to confirm first.
 * (The 2-second hold is tested in SosButton.test.tsx.)
 */
async function openSosSheet() {
  fireEvent.click(sos())
  const confirm = await openDialog('Open SOS?')
  fireEvent.click(within(confirm).getByRole('button', { name: 'Open SOS' }))
  return openDialog('SOS')
}

describe('AppShell', () => {
  const originalScrollTo = Element.prototype.scrollTo
  let scrollTo: ReturnType<typeof vi.fn>

  beforeEach(() => {
    // jsdom has no scrolling; record calls instead.
    scrollTo = vi.fn()
    Element.prototype.scrollTo = scrollTo as unknown as typeof Element.prototype.scrollTo
  })
  afterEach(() => {
    Element.prototype.scrollTo = originalScrollTo
    untrack?.()
  })

  it('slides forward to a new screen and back to the previous one', async () => {
    renderAt(['/'])
    await h1('Home')
    expect(screenFrame()).toHaveAttribute('data-dir', 'none')

    fireEvent.click(screen.getByRole('link', { name: 'Settings' }))
    await h1('Settings')
    expect(screenFrame()).toHaveAttribute('data-dir', 'forward')

    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    await h1('Home')
    expect(screenFrame()).toHaveAttribute('data-dir', 'back')
  })

  it('moves focus to the new heading when the focused control left with the old screen', async () => {
    renderAt(['/', '/settings'])
    await h1('Settings')
    const back = screen.getByRole('button', { name: 'Back' })
    back.focus()
    fireEvent.click(back)

    expect(await h1('Home')).toHaveFocus()
  })

  it('keeps focus on the tab bar when switching tabs', async () => {
    renderAt(['/'])
    await h1('Home')
    tab('Map').focus()
    fireEvent.click(tab('Map'))
    await h1('Map')

    expect(tab('Map')).toHaveFocus()
  })

  it('shows the five tabs in order and marks the current one', async () => {
    renderAt(['/quest'])
    await h1('Quest')
    const names = within(nav())
      .getAllByRole('link')
      .map((link) => link.textContent)
    expect(names).toEqual(['Home', 'Quest', 'Ride', 'Map', 'Pitstop'])
    expect(tab('Quest')).toHaveAttribute('aria-current', 'page')
    expect(tab('Home')).not.toHaveAttribute('aria-current')
  })

  it('switches screens from the tab bar', async () => {
    const router = renderAt(['/'])
    fireEvent.click(tab('Map'))
    await h1('Map')
    expect(router.state.location.pathname).toBe('/map')
    expect(router.state.historyAction).toBe('PUSH')
    expect(tab('Map')).toHaveAttribute('aria-current', 'page')
  })

  it('tapping the current tab scrolls to the top and does not navigate', async () => {
    const router = renderAt(['/', '/quest'])
    await h1('Quest')
    const before = router.state.location.key

    fireEvent.click(tab('Quest'))

    expect(router.state.location.key).toBe(before)
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' })
  })

  it('back returns to the previous screen', async () => {
    const router = renderAt(['/', '/settings'])
    await h1('Settings')
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    await h1('Home')
    expect(router.state.historyAction).toBe('POP')
  })

  it.each([
    ['/ride-out', '/ride', 'Ride'],
    ['/adventure', '/ride', 'Ride'],
    ['/weather', '/', 'Home'],
    ['/apex', '/pitstop', 'Pitstop'],
  ])('the old address %s opens %s', async (old, path, title) => {
    const router = renderAt([old])
    await h1(title)
    expect(router.state.location.pathname).toBe(path)
    expect(router.state.historyAction).toBe('REPLACE')
  })

  it('the five tabs have no Back: their title stands in the first row', async () => {
    renderAt(['/', '/pitstop'])
    const title = await h1('Pitstop')
    expect(title.parentElement).toHaveClass('first-row')
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull()
  })

  it('back on a screen opened directly goes Home without adding history', async () => {
    const router = renderAt(['/garage'])
    await h1('Garage')
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    await h1('Home')
    expect(router.state.historyAction).toBe('REPLACE')
    expect(router.state.location.state).toEqual({ navDirection: 'back' })
  })

  it('Sign in has no tab bar and no SOS pill; Continue as guest brings both', async () => {
    renderAt(['/sign-in'])
    await screen.findByRole('button', { name: 'Continue as guest' })
    expect(nav()).toHaveAttribute('inert')
    expect(nav()).toHaveClass('is-hidden')
    expect(screen.queryByRole('button', { name: 'SOS, get help', hidden: true })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Continue as guest' }))
    fireEvent.click(await screen.findByRole('button', { name: "Yes, I'm 16 or older" }))
    await h1('Home')
    expect(nav()).not.toHaveAttribute('inert')
    expect(sos().closest('[inert]')).toBeNull()
  })

  it('SOS opens a modal sheet with Call 112 and makes the app behind it inert', async () => {
    renderAt(['/'])
    await h1('Home')

    const dialog = await openSosSheet()
    expect(within(dialog).getByRole('link', { name: 'Call 112' })).toHaveAttribute(
      'href',
      'tel:112',
    )
    expect(dialog).toHaveTextContent('never replaces emergency services')
    const behind = document.querySelector('.sheet-host')
    expect(behind).toHaveAttribute('inert')

    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))
    expect(behind).not.toHaveAttribute('inert')
  })

  it('gives an open sheet its own history entry, so Back closes it and stays on the screen', async () => {
    const router = renderAt(['/', '/quest'])
    await h1('Quest')
    const screenKey = router.state.location.key

    const dialog = await openSosSheet()
    expect(router.state.historyAction).toBe('PUSH')
    expect(router.state.location.pathname).toBe('/quest')

    // The browser back button / Android back gesture.
    await act(() => router.navigate(-1))

    await waitFor(() => expect(dialog).not.toHaveClass('is-open'))
    expect(router.state.location.key).toBe(screenKey)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Quest')
  })

  it('closing the sheet with its controls removes its history entry', async () => {
    const router = renderAt(['/', '/quest'])
    await h1('Quest')
    const screenKey = router.state.location.key

    const dialog = await openSosSheet()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))

    await waitFor(() => expect(router.state.location.key).toBe(screenKey))
    expect(router.state.historyAction).toBe('POP')
    expect(dialog).not.toHaveClass('is-open')
  })

  it('shows the strip behind SOS only while the screen is scrolled, and not on a new screen', async () => {
    renderAt(['/'])
    await h1('Home')
    const scrim = document.querySelector('.top-scrim')
    const scrollTo = (top: number) => {
      const frame = screenFrame()!
      frame.scrollTop = top
      fireEvent.scroll(frame)
    }
    expect(scrim).not.toHaveClass('is-on')

    scrollTo(120)
    expect(scrim).toHaveClass('is-on')
    scrollTo(0)
    expect(scrim).not.toHaveClass('is-on')

    scrollTo(120)
    fireEvent.click(tab('Map'))
    await h1('Map')
    expect(scrim).not.toHaveClass('is-on')
  })

  it('every first row holds the tab title or Back, leaving its right end for SOS', async () => {
    renderAt(['/'])
    await h1('Home')
    const homeRow = document.querySelector('.screen .first-row')!
    expect(within(homeRow as HTMLElement).getByRole('heading', { level: 1 })).toHaveTextContent(
      'Home',
    )

    fireEvent.click(screen.getByRole('link', { name: 'Settings' }))
    await h1('Settings')
    const settingsRow = document.querySelector('.screen .first-row')!
    expect(within(settingsRow as HTMLElement).getByRole('button', { name: 'Back' })).toBeVisible()
  })

  it('a sheet opened straight after closing one still opens, with a single history entry', async () => {
    const router = renderAt(['/', '/quest'])
    await h1('Quest')
    const screenKey = router.state.location.key

    fireEvent.click(sos())
    const dialog = await openDialog('Open SOS?')
    // Close, and open again before the close has stepped back off the sheet's entry.
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    fireEvent.click(sos())

    await openDialog('Open SOS?')
    // One Back step closes it and stays on Quest: no entry was left behind.
    await act(() => router.navigate(-1))
    await waitFor(() => expect(dialog).not.toHaveClass('is-open'))
    expect(router.state.location.key).toBe(screenKey)
  })

  it('a sheet opened while the closed one slides down stays open when that slide-down ends', async () => {
    // Under load, React may handle the end of the old sheet's slide-down only after the new
    // sheet has shown (it doesn't interrupt the router's render for it). Same order here: the
    // router's updates go first (no transitions), the end of the slide-down last (a transition).
    const router = createMemoryRouter(routes, { initialEntries: ['/'] })
    untrack = trackNavDirection(router, () => null)
    render(<RouterProvider router={router} useTransitions={false} />)
    await h1('Home')

    fireEvent.click(sos())
    const dialog = await openDialog('Open SOS?')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(sheetIdOf(router.state.location.state)).toBeUndefined())

    await act(async () => {
      fireEvent.click(sos())
      startTransition(() => endSlide(dialog))
    })

    await openDialog('Open SOS?')
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)))
    expect(dialog).toHaveClass('is-open')
    expect(sheetIdOf(router.state.location.state)).toBeDefined()
  })

  it('sends unknown addresses Home', async () => {
    const router = renderAt(['/no-such-screen'])
    await h1('Home')
    expect(router.state.location.pathname).toBe('/')
  })
})
