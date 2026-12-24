import { useRef, type PointerEvent } from 'react'

/** How long a finger rests on a message before its options open. */
export const LONG_PRESS_MS = 500
/** A finger that moves this far is scrolling, not pressing. */
const MOVE_PX = 10

/**
 * A long press on a message (DESIGN.md, Chat): a finger held still for half a second, or the
 * context menu (right click, and Android's own long press). Scrolling never opens it.
 */
export function useLongPress(onLong: () => void) {
  const timer = useRef<number | undefined>(undefined)
  const start = useRef<{ x: number; y: number } | null>(null)
  // The finger lifted after a long press still "clicks" what it was on (a photo, Directions).
  const pressed = useRef(false)

  function cancel() {
    window.clearTimeout(timer.current)
    start.current = null
  }

  return {
    onPointerDown(event: PointerEvent) {
      pressed.current = false
      if (event.pointerType === 'mouse') return
      cancel()
      start.current = { x: event.clientX, y: event.clientY }
      timer.current = window.setTimeout(() => {
        start.current = null
        pressed.current = true
        onLong()
      }, LONG_PRESS_MS)
    },
    onClickCapture(event: { preventDefault: () => void; stopPropagation: () => void }) {
      if (!pressed.current) return
      pressed.current = false
      event.preventDefault()
      event.stopPropagation()
    },
    onPointerMove(event: PointerEvent) {
      const from = start.current
      if (from && Math.hypot(event.clientX - from.x, event.clientY - from.y) > MOVE_PX) cancel()
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onPointerLeave: cancel,
    onContextMenu(event: { preventDefault: () => void }) {
      event.preventDefault()
      cancel()
      onLong()
    },
  }
}
