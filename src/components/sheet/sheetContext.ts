import { createContext, useContext, type ReactNode } from 'react'

export interface OpenSheetOptions {
  /** Accessible name of the dialog, e.g. "SOS". */
  label: string
}

export interface SheetApi {
  /** Opens the bottom sheet with this content (replacing any open sheet). */
  open: (content: ReactNode, options: OpenSheetOptions) => void
  close: () => void
}

export const SheetContext = createContext<SheetApi | null>(null)

export function useSheet(): SheetApi {
  const api = useContext(SheetContext)
  if (!api) throw new Error('useSheet must be used inside <SheetProvider>')
  return api
}
