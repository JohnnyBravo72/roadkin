import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../icons/Icon'
import './BottomSheet.css'

/** Dragging the handle down further than this closes the sheet (prototype: 70 px). */
export const CLOSE_DRAG_PX = 70

interface BottomSheetProps {
  open: boolean
  /** Accessible name of the dialog. */
  label: string
  onClose: () => void
  /** Called when the close animation has finished, so the content can be unmounted. */
  onClosed?: () => void
  children: ReactNode
}

/**
 * Modal bottom sheet ported from the prototype: slides up over a backdrop, closes with the
 * close button, the backdrop, Escape, or by dragging the handle down.
 * The parent makes the rest of the app inert while it is open (see SheetProvider).
 */
export function BottomSheet({ open, label, onClose, onClosed, children }: BottomSheetProps) {
  const { t } = useTranslation()
  const sheetRef = useRef<HTMLDivElement>(null)
  // The one pointer dragging the handle (a second finger is ignored).
  const drag = useRef<{ pointerId: number; startY: number; dy: number } | null>(null)
  const [dragY, setDragY] = useState<number | null>(null)

  useEffect(() => {
    if (!open) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  // Focus moves into the sheet when it opens and back to what opened it when it closes.
  useEffect(() => {
    if (!open) return
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    sheetRef.current?.focus()
    return () => opener?.focus()
  }, [open])

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!open || event.button !== 0 || drag.current) return
    drag.current = { pointerId: event.pointerId, startY: event.clientY, dy: 0 }
    event.currentTarget.setPointerCapture(event.pointerId)
    setDragY(0)
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const current = drag.current
    if (!current || event.pointerId !== current.pointerId) return
    current.dy = Math.max(0, event.clientY - current.startY)
    setDragY(current.dy)
  }

  function endDrag(event: PointerEvent<HTMLDivElement>, allowClose: boolean) {
    const current = drag.current
    if (!current || event.pointerId !== current.pointerId) return
    drag.current = null
    setDragY(null)
    if (allowClose && open && current.dy > CLOSE_DRAG_PX) onClose()
  }

  // If the sheet closes mid-drag (Escape, navigation), it slides away at once instead of
  // staying under the finger until it lifts.
  const dragging = open && dragY !== null
  const className = ['sheet', open && 'is-open', dragging && 'is-dragging']
    .filter(Boolean)
    .join(' ')

  return (
    <>
      <div
        className={open ? 'sheet-backdrop is-on' : 'sheet-backdrop'}
        aria-hidden="true"
        onClick={onClose}
      />
      <div
        ref={sheetRef}
        className={className}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        inert={!open}
        style={dragging ? { transform: `translateY(${dragY}px)` } : undefined}
        onTransitionEnd={(event) => {
          if (!open && event.target === event.currentTarget && event.propertyName === 'transform') {
            onClosed?.()
          }
        }}
      >
        <div
          className="sheet__handle"
          aria-hidden="true"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={(event) => endDrag(event, true)}
          onPointerCancel={(event) => endDrag(event, false)}
          onLostPointerCapture={(event) => endDrag(event, false)}
        />
        <button
          type="button"
          className="iconbtn sheet__close"
          aria-label={t('sheet.close')}
          onClick={onClose}
        >
          <Icon name="x" />
        </button>
        <div className="sheet__body">{children}</div>
      </div>
    </>
  )
}
