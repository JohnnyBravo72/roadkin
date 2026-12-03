import { useRef, type PointerEvent } from 'react'

/** How far a finger must move sideways to count as a swipe. */
export const SWIPE_MIN_PX = 50

interface SwipeOptions {
  /** The finger moved to the left (on to the next item). */
  onLeft: () => void
  /** The finger moved to the right (back to the previous item). */
  onRight: () => void
}

/**
 * Sideways swipes by touch or pen; a mouse drag selects text instead. Give the element
 * `touch-action: pan-y`: the browser keeps vertical scrolling (and cancels the swipe when it
 * scrolls) but leaves sideways moves to the app.
 */
export function useSwipe({ onLeft, onRight }: SwipeOptions) {
  const start = useRef<{ pointerId: number; x: number; y: number } | null>(null)

  return {
    onPointerDown(event: PointerEvent) {
      if (event.pointerType === 'mouse' || !event.isPrimary) return
      start.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY }
    },
    onPointerUp(event: PointerEvent) {
      const from = start.current
      if (!from || event.pointerId !== from.pointerId) return
      start.current = null
      const dx = event.clientX - from.x
      const dy = event.clientY - from.y
      // Mostly sideways, and far enough: not a tap, and not a scroll that ended sideways.
      if (Math.abs(dx) < SWIPE_MIN_PX || Math.abs(dx) < 2 * Math.abs(dy)) return
      if (dx < 0) onLeft()
      else onRight()
    },
    onPointerCancel() {
      start.current = null
    },
  }
}
