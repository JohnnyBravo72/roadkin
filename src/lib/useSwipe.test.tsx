import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SWIPE_MIN_PX, useSwipe } from './useSwipe'

const onLeft = vi.fn()
const onRight = vi.fn()

function Swipeable() {
  return <div data-testid="area" {...useSwipe({ onLeft, onRight })} />
}

const area = () => screen.getByTestId('area')
const finger = { pointerId: 1, pointerType: 'touch', isPrimary: true }

/** A finger from (0, 0) to (dx, dy). */
function swipe(dx: number, dy = 0, pointer: object = finger) {
  fireEvent.pointerDown(area(), { ...pointer, clientX: 0, clientY: 0 })
  fireEvent.pointerUp(area(), { ...pointer, clientX: dx, clientY: dy })
}

describe('useSwipe', () => {
  beforeEach(() => {
    onLeft.mockReset()
    onRight.mockReset()
    render(<Swipeable />)
  })

  it('a swipe to the left or right calls the matching side', () => {
    swipe(-SWIPE_MIN_PX - 10)
    expect(onLeft).toHaveBeenCalledOnce()
    swipe(SWIPE_MIN_PX + 10, 12)
    expect(onRight).toHaveBeenCalledOnce()
  })

  it('a tap, a short move or a mostly vertical move is not a swipe', () => {
    swipe(0)
    swipe(-(SWIPE_MIN_PX - 5))
    swipe(-80, -60)
    expect(onLeft).not.toHaveBeenCalled()
    expect(onRight).not.toHaveBeenCalled()
  })

  it('ignores the mouse, a second finger and a swipe the browser cancelled', () => {
    swipe(-100, 0, { ...finger, pointerType: 'mouse' })
    swipe(-100, 0, { ...finger, isPrimary: false })

    fireEvent.pointerDown(area(), { ...finger, clientX: 0, clientY: 0 })
    fireEvent.pointerCancel(area(), finger)
    fireEvent.pointerUp(area(), { ...finger, clientX: -100, clientY: 0 })

    expect(onLeft).not.toHaveBeenCalled()
  })
})
