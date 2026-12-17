import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Icon } from '../icons/Icon'
import type { IconName } from '../icons/iconNames'
import { ToastContext, type ToastOptions } from './toastContext'
import './Toast.css'

/** How long a toast stays on screen (prototype: 2.4 s). */
export const TOAST_MS = 2400
/** The same for a toast that must not be missed (`long`). */
export const LONG_TOAST_MS = 6000
/** Signs that somebody is at the window: a `long` toast waits for one when it isn't in use. */
const IN_USE = ['focus', 'pointerdown', 'keydown'] as const

interface ToastState {
  id: number
  message: string
  icon: IconName
  long: boolean
  visible: boolean
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastState>({
    id: 0,
    message: '',
    icon: 'check',
    long: false,
    visible: false,
  })

  const show = useCallback((message: string, options?: ToastOptions) => {
    setToast((t) => ({
      id: t.id + 1,
      message,
      icon: options?.icon ?? 'check',
      long: options?.long ?? false,
      visible: true,
    }))
  }, [])

  // Each new toast restarts the timer; the previous timer is cleared by the effect cleanup.
  // Hiding also empties the live region, so screen readers can't come across an old message.
  // (Opacity drops to 0 at once, as in the prototype, so clearing the text is never visible.)
  useEffect(() => {
    if (!toast.visible) return
    const id = toast.id
    let timer: number | undefined
    const stopWaiting = () => {
      for (const event of IN_USE) window.removeEventListener(event, count, true)
    }
    function count() {
      stopWaiting()
      timer = window.setTimeout(
        () => setToast((t) => (t.id === id ? { ...t, visible: false, message: '' } : t)),
        toast.long ? LONG_TOAST_MS : TOAST_MS,
      )
    }
    if (toast.long && !document.hasFocus()) {
      for (const event of IN_USE) window.addEventListener(event, count, true)
    } else count()
    return () => {
      stopWaiting()
      window.clearTimeout(timer)
    }
  }, [toast.id, toast.long, toast.visible])

  return (
    <ToastContext value={show}>
      {children}
      {/* The live region is always present so screen readers announce each new message. */}
      <div className="toast-region" role="status" aria-live="polite" aria-atomic="true">
        <div className={toast.visible ? 'toast is-on' : 'toast'}>
          <Icon name={toast.icon} />
          {/* Keyed by id so the same message twice is announced twice. */}
          <span key={toast.id}>{toast.message}</span>
        </div>
      </div>
    </ToastContext>
  )
}
