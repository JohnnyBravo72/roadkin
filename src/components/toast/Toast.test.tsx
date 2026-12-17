import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LONG_TOAST_MS, TOAST_MS, ToastProvider } from './ToastProvider'
import { useToast } from './toastContext'

function Trigger({ message, long }: { message: string; long?: boolean }) {
  const toast = useToast()
  return <button onClick={() => toast(message, { long })}>{message}</button>
}

function setup() {
  render(
    <ToastProvider>
      <Trigger message="Saved" />
      <Trigger message="Joined" />
      <Trigger message="Removed" long />
    </ToastProvider>,
  )
  const toastEl = () => screen.getByRole('status').firstElementChild!
  return { toastEl }
}

describe('ToastProvider', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('shows the message in a polite live region', () => {
    const { toastEl } = setup()
    expect(toastEl()).not.toHaveClass('is-on')

    fireEvent.click(screen.getByRole('button', { name: 'Saved' }))

    expect(screen.getByRole('status')).toHaveTextContent('Saved')
    expect(screen.getByRole('status')).toHaveAttribute('aria-live', 'polite')
    expect(toastEl()).toHaveClass('is-on')
  })

  it('hides after 2.4 seconds', () => {
    const { toastEl } = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Saved' }))

    act(() => vi.advanceTimersByTime(TOAST_MS - 1))
    expect(toastEl()).toHaveClass('is-on')
    act(() => vi.advanceTimersByTime(1))
    expect(toastEl()).not.toHaveClass('is-on')
    // The old message is gone from the live region.
    expect(screen.getByRole('status')).toHaveTextContent(/^$/)
  })

  it('keeps a long one for 6 seconds, unless another replaces it', () => {
    const { toastEl } = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Removed' }))
    act(() => vi.advanceTimersByTime(LONG_TOAST_MS - 1))
    expect(toastEl()).toHaveClass('is-on')
    act(() => vi.advanceTimersByTime(1))
    expect(toastEl()).not.toHaveClass('is-on')

    fireEvent.click(screen.getByRole('button', { name: 'Removed' }))
    fireEvent.click(screen.getByRole('button', { name: 'Saved' }))
    act(() => vi.advanceTimersByTime(TOAST_MS))
    expect(toastEl()).not.toHaveClass('is-on')
  })

  it('keeps a long one until the window is in use, then for 6 seconds; others go as usual', () => {
    const focus = vi.spyOn(document, 'hasFocus').mockReturnValue(false)
    const { toastEl } = setup()
    for (const sign of ['focus', 'pointerdown', 'keydown']) {
      fireEvent.click(screen.getByRole('button', { name: 'Removed' }))
      act(() => vi.advanceTimersByTime(600_000))
      expect(toastEl()).toHaveClass('is-on')
      act(() => void window.dispatchEvent(new Event(sign)))
      act(() => vi.advanceTimersByTime(LONG_TOAST_MS - 1))
      expect(toastEl()).toHaveClass('is-on')
      act(() => vi.advanceTimersByTime(1))
      expect(toastEl()).not.toHaveClass('is-on')
    }

    fireEvent.click(screen.getByRole('button', { name: 'Saved' }))
    act(() => vi.advanceTimersByTime(TOAST_MS))
    expect(toastEl()).not.toHaveClass('is-on')
    expect(focus).toHaveBeenCalled()
  })

  it('restarts the timer when a new toast replaces the current one', () => {
    const { toastEl } = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Saved' }))
    act(() => vi.advanceTimersByTime(2000))
    fireEvent.click(screen.getByRole('button', { name: 'Joined' }))

    expect(screen.getByRole('status')).toHaveTextContent('Joined')
    act(() => vi.advanceTimersByTime(2000))
    expect(toastEl()).toHaveClass('is-on')
    act(() => vi.advanceTimersByTime(400))
    expect(toastEl()).not.toHaveClass('is-on')
  })

  it('throws a helpful error outside the provider', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => render(<Trigger message="x" />)).toThrow(/ToastProvider/)
  })
})
