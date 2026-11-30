import { createContext, useContext } from 'react'
import type { IconName } from '../icons/iconNames'

export interface ToastOptions {
  /** Icon before the message (default: a check mark, for confirmations). */
  icon?: IconName
}

export type ShowToast = (message: string, options?: ToastOptions) => void

export const ToastContext = createContext<ShowToast | null>(null)

/** Shows a short message at the top of the screen for 2.4 seconds. */
export function useToast(): ShowToast {
  const show = useContext(ToastContext)
  if (!show) throw new Error('useToast must be used inside <ToastProvider>')
  return show
}
