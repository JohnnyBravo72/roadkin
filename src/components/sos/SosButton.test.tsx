import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../../app/router'
import { HAPTIC_MS, HOLD_MS, TAP_AGAIN_MS } from './useHoldToActivate'

async function renderAt(path = '/') {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(<RouterProvider router={router} />)
  await screen.findByRole('heading', { level: 1 })
  return router
}

/** Fake clock for the hold: timers, animation frames and performance.now(). */
function startFakeClock() {
  vi.useFakeTimers({
    toFake: [
      'setTimeout',
      'clearTimeout',
      'requestAnimationFrame',
      'cancelAnimationFrame',
      'performance',
    ],
  })
}

const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms))
const sos = () => screen.getByRole('button', { name: 'SOS, get help', hidden: true })
const sheet = () => document.querySelector('.sheet')!
const ring = () => document.querySelector<SVGPathElement>('.sos__ring-fill')!
const toastText = () => document.querySelector('.toast-region')!.textContent

const pointer = { pointerId: 1, button: 0, isPrimary: true, clientX: 0, clientY: 0 }
const pressDown = () => fireEvent.pointerDown(sos(), pointer)
const letGo = () => fireEvent.pointerUp(sos(), pointer)
/** A real quick tap: press, let go, and the click that follows. */
function tap() {
  pressDown()
  act(() => vi.advanceTimersByTime(120))
  letGo()
  fireEvent.click(sos(), { detail: 1 })
}

/** The sheet dialog, once it has opened with this name. */
async function openDialog(name: string) {
  const dialog = screen.getByRole('dialog', { name, hidden: true })
  await waitFor(() => expect(dialog).toHaveClass('is-open'))
  return dialog
}

function stubVibrate(value: ((pattern: VibratePattern) => boolean) | undefined) {
  Object.defineProperty(navigator, 'vibrate', { value, configurable: true, writable: true })
}

describe('SOS pill', () => {
  afterEach(() => {
    vi.useRealTimers()
    Reflect.deleteProperty(navigator, 'vibrate')
  })

  it('opens SOS after a 2-second hold, with a haptic tick', async () => {
    const vibrate = vi.fn(() => true)
    stubVibrate(vibrate)
    await renderAt('/')
    startFakeClock()

    pressDown()
    await advance(HOLD_MS - 1)
    expect(sheet()).not.toHaveClass('is-open')
    expect(vibrate).not.toHaveBeenCalled()

    await advance(1)
    vi.useRealTimers()
    const dialog = await openDialog('SOS')
    expect(within(dialog).getByRole('link', { name: 'Call 112' })).toHaveAttribute(
      'href',
      'tel:112',
    )
    expect(vibrate).toHaveBeenCalledOnce()
    expect(vibrate).toHaveBeenCalledWith(HAPTIC_MS)

    // Letting go afterwards changes nothing.
    letGo()
    fireEvent.click(sos(), { detail: 1 })
    expect(dialog).toHaveClass('is-open')
    expect(toastText()).toBe('')
  })

  it('still opens on phones without vibration (iPhone)', async () => {
    stubVibrate(undefined)
    await renderAt('/')
    startFakeClock()

    pressDown()
    await advance(HOLD_MS)
    vi.useRealTimers()
    await openDialog('SOS')
  })

  it('fills the ring while held and empties it when let go', async () => {
    await renderAt('/')
    startFakeClock()

    pressDown()
    expect(sos()).toHaveClass('is-holding')
    await advance(HOLD_MS / 2)
    expect(Number(ring().style.strokeDashoffset)).toBeCloseTo(50, 0)

    letGo()
    expect(sos()).not.toHaveClass('is-holding')
    expect(ring().style.strokeDashoffset).toBe('100')
  })

  it('a quick tap only shows "Hold to call for help"', async () => {
    const router = await renderAt('/')
    const entry = router.state.location.key
    startFakeClock()

    tap()

    expect(toastText()).toBe('Hold to call for help')
    expect(document.querySelector('.toast use')).toHaveAttribute('href', '#i-clock')
    await advance(HOLD_MS)
    expect(sheet()).not.toHaveClass('is-open')
    expect(router.state.location.key).toBe(entry)
  })

  it('a second tap soon after the hint opens the confirm step', async () => {
    await renderAt('/')
    startFakeClock()

    tap()
    await advance(TAP_AGAIN_MS - 500)
    tap()

    vi.useRealTimers()
    await openDialog('Open SOS?')
  })

  it('a tap long after the hint only hints again', async () => {
    await renderAt('/')
    startFakeClock()

    tap()
    await advance(TAP_AGAIN_MS + 1)
    tap()

    expect(toastText()).toBe('Hold to call for help')
    expect(sheet()).not.toHaveClass('is-open')
  })

  it('sliding off the pill cancels the hold without a hint', async () => {
    await renderAt('/')
    startFakeClock()

    pressDown()
    await advance(500)
    fireEvent.pointerMove(sos(), { ...pointer, clientX: 120, clientY: 120 })
    expect(sos()).not.toHaveClass('is-holding')
    await advance(HOLD_MS)
    letGo()
    fireEvent.click(sos(), { detail: 1 })

    expect(sheet()).not.toHaveClass('is-open')
    expect(toastText()).toBe('')
  })

  it('a cancelled pointer (system gesture) cancels the hold', async () => {
    await renderAt('/')
    startFakeClock()

    pressDown()
    fireEvent.pointerCancel(sos(), pointer)
    await advance(HOLD_MS)

    expect(sheet()).not.toHaveClass('is-open')
    expect(toastText()).toBe('')
  })

  it('Enter, Space or a screen reader get the confirm step; Open SOS swaps in SOS', async () => {
    const router = await renderAt('/')

    // Keyboard and screen-reader activation is a click without a press (detail 0).
    fireEvent.click(sos())
    const dialog = await openDialog('Open SOS?')
    const entry = router.state.location.key
    const open = within(dialog).getByRole('button', { name: 'Open SOS' })
    await waitFor(() => expect(open).toHaveFocus())
    expect(dialog).toHaveTextContent('This opens SOS, where you can also call 112.')

    fireEvent.click(open)

    await waitFor(() => expect(dialog).toHaveAccessibleName('SOS'))
    expect(within(dialog).getByRole('link', { name: 'Call 112' })).toBeInTheDocument()
    // Focus moves to the new content; the sheet keeps its one history entry.
    await waitFor(() => expect(dialog).toHaveFocus())
    expect(router.state.location.key).toBe(entry)
  })

  it('Cancel closes the confirm step and returns focus to SOS', async () => {
    await renderAt('/')
    sos().focus()
    fireEvent.click(sos())
    const dialog = await openDialog('Open SOS?')

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))

    await waitFor(() => expect(dialog).not.toHaveClass('is-open'))
    expect(sos()).toHaveFocus()
  })

  it('a held-down Enter key cannot run through the confirm step', async () => {
    await renderAt('/')
    fireEvent.click(sos())
    const dialog = await openDialog('Open SOS?')
    const open = within(dialog).getByRole('button', { name: 'Open SOS' })

    // fireEvent returns false when the default action (pressing the button) was prevented.
    expect(fireEvent.keyDown(open, { key: 'Enter', repeat: true })).toBe(false)
    expect(fireEvent.keyDown(open, { key: 'Enter' })).toBe(true)
  })

  it('a long press opens no context menu', async () => {
    await renderAt('/')
    expect(fireEvent.contextMenu(sos())).toBe(false)
  })

  for (const path of ['/welcome', '/sign-in']) {
    it(`is not on ${path}, like the tab bar: the rider is not in the app yet`, async () => {
      await renderAt(path)
      expect(screen.queryByRole('button', { name: 'SOS, get help', hidden: true })).toBeNull()
      expect(screen.getByRole('navigation', { name: 'Main', hidden: true })).toHaveAttribute(
        'inert',
      )
    })
  }
})
