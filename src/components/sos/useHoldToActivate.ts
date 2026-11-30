import { useCallback, useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react'

/** How long SOS must be held to open (DESIGN.md §4). */
export const HOLD_MS = 2000
/** A second quick tap this soon after the hint opens the confirm step instead. */
export const TAP_AGAIN_MS = 3000
/** The haptic tick when a hold completes. Phones without vibration (iPhone) skip it. */
export const HAPTIC_MS = 30
/** How far the finger may slide past the button's edge before the hold is cancelled. */
export const MOVE_SLOP_PX = 16
/** The click that belongs to a press arrives right after its release. */
const CLICK_AFTER_RELEASE_MS = 1000

interface HoldOptions {
  /** The button was held down for HOLD_MS. */
  onHold: () => void
  /** A quick tap, or a press let go too early: tell the rider to hold. */
  onHint: () => void
  /**
   * Activation without a press: Enter or Space, or a screen reader's activation. Also a second
   * quick tap within TAP_AGAIN_MS of the hint, for riders who can't hold (stiff gloves,
   * an injured hand). Opens the confirm step.
   */
  onConfirm: () => void
}

interface Press {
  pointerId: number
  start: number
  timer: number
  frame: number
}

function hapticTick() {
  if (typeof navigator.vibrate === 'function') navigator.vibrate(HAPTIC_MS)
}

/**
 * Press-and-hold for a button: a press held for HOLD_MS calls onHold, with a haptic tick.
 * Progress goes to `ringRef` (an SVG path with pathLength 100) as stroke-dashoffset, set from
 * JavaScript so it still fills with "reduce motion" on: it is progress, not decoration.
 */
export function useHoldToActivate({ onHold, onHint, onConfirm }: HoldOptions) {
  const ringRef = useRef<SVGPathElement>(null)
  const press = useRef<Press | null>(null)
  const hintedAt = useRef<number | null>(null)
  const releasedAt = useRef(-Infinity)
  const [holding, setHolding] = useState(false)

  // The hold timer outlives the render that started it: always call the latest callbacks.
  const callbacks = useRef({ onHold, onHint, onConfirm })
  useEffect(() => {
    callbacks.current = { onHold, onHint, onConfirm }
  })

  const showProgress = useCallback((fraction: number) => {
    ringRef.current?.style.setProperty('stroke-dashoffset', String(100 - 100 * fraction))
  }, [])

  /** Ends the current press without doing anything. */
  const cancel = useCallback(() => {
    const current = press.current
    if (!current) return
    press.current = null
    window.clearTimeout(current.timer)
    cancelAnimationFrame(current.frame)
    setHolding(false)
    showProgress(0)
  }, [showProgress])

  // Leaving the app mid-hold cancels it.
  useEffect(() => {
    if (!holding) return
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') cancel()
    }
    window.addEventListener('blur', cancel)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('blur', cancel)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [holding, cancel])

  // No timer survives the button.
  useEffect(() => cancel, [cancel])

  function complete() {
    if (!press.current) return
    cancel()
    hintedAt.current = null
    hapticTick()
    callbacks.current.onHold()
  }

  function onPointerDown(event: PointerEvent<HTMLButtonElement>) {
    // Primary button or first finger only; a second finger is ignored.
    if (event.isPrimary === false || event.button > 0 || press.current) return
    // Keep getting this pointer's events even if it slides off the button.
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      // Not a live pointer (synthetic event): nothing to capture.
    }
    const frame = () => {
      const current = press.current
      if (!current) return
      showProgress(Math.min(1, (performance.now() - current.start) / HOLD_MS))
      current.frame = requestAnimationFrame(frame)
    }
    press.current = {
      pointerId: event.pointerId,
      start: performance.now(),
      timer: window.setTimeout(complete, HOLD_MS),
      frame: requestAnimationFrame(frame),
    }
    setHolding(true)
  }

  function onPointerMove(event: PointerEvent<HTMLButtonElement>) {
    const current = press.current
    if (!current || event.pointerId !== current.pointerId) return
    const r = event.currentTarget.getBoundingClientRect()
    const off =
      event.clientX < r.left - MOVE_SLOP_PX ||
      event.clientX > r.right + MOVE_SLOP_PX ||
      event.clientY < r.top - MOVE_SLOP_PX ||
      event.clientY > r.bottom + MOVE_SLOP_PX
    if (off) cancel()
  }

  function onPointerUp(event: PointerEvent<HTMLButtonElement>) {
    releasedAt.current = performance.now()
    const current = press.current
    if (!current || event.pointerId !== current.pointerId) return
    cancel()
    // Let go before the hold completed: a tap. A second tap soon after the hint confirms.
    if (hintedAt.current !== null && releasedAt.current - hintedAt.current <= TAP_AGAIN_MS) {
      hintedAt.current = null
      callbacks.current.onConfirm()
    } else {
      hintedAt.current = releasedAt.current
      callbacks.current.onHint()
    }
  }

  /** The system took the pointer (a gesture, a call): cancel quietly. */
  function onPointerLost(event: PointerEvent<HTMLButtonElement>) {
    if (press.current && event.pointerId === press.current.pointerId) cancel()
  }

  function onClick(event: MouseEvent<HTMLButtonElement>) {
    // The click that follows a press was already handled as that press.
    const fromPress =
      event.detail !== 0 && performance.now() - releasedAt.current < CLICK_AFTER_RELEASE_MS
    if (fromPress) return
    // No press: Enter or Space, or a screen reader. They get the confirm step, not a hold.
    hintedAt.current = null
    callbacks.current.onConfirm()
  }

  return {
    holding,
    ringRef,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel: onPointerLost,
      onLostPointerCapture: onPointerLost,
      onClick,
      // A long press must not open the browser's context menu.
      onContextMenu: (event: MouseEvent) => event.preventDefault(),
    },
  }
}
