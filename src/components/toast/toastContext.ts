import { createContext, useContext } from 'react'
import type { IconName } from '../icons/iconNames'

export interface ToastOptions {
  /** Icon before the message (default: a check mark, for confirmations). */
  icon?: IconName
  /** Stays 6 seconds: a removal or a cancellation the rider must not miss. */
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
