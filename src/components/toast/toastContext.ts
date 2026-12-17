import { createContext, useContext } from 'react'
import type { IconName } from '../icons/iconNames'

export interface ToastOptions {
  /** Icon before the message (default: a check mark, for confirmations). */
  icon?: IconName
  /**
   * A removal or a cancellation the rider must not miss: stays 6 seconds, counted from when the
   * window is in use (a computer can be locked while the page still counts as visible).
   */
  long?: boolean
}

export type ShowToast = (message: string, options?: ToastOptions) => void

export const ToastContext = createContext<ShowToast | null>(null)

/** Shows a short message at the top of the screen for 2.4 seconds (`long`: 6). */
export function useToast(): ShowToast {
  const show = useContext(ToastContext)
  if (!show) throw new Error('useToast must be used inside <ToastProvider>')
  return show
}
