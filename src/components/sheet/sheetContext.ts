import { createContext, useContext, type ReactNode } from 'react'

export interface OpenSheetOptions {
  /** Accessible name of the dialog, e.g. "SOS". */
  label: string
  /**
   * The sheet takes its full height (88 % of the screen) and its body is a column the content
   * can stretch in, so the content keeps its actions on screen without scrolling (the map
   * picker). Otherwise the sheet is as tall as its content, and scrolls past 88 %.
   */
  fill?: boolean
}

export interface SheetApi {
  /**
   * Opens the bottom sheet with this content (replacing the content of an open sheet).
   * The sheet gets its own history entry, so Back closes it. To leave the screen from inside
   * a sheet, navigate with `{ replace: true }`: the new screen takes the sheet's place in history.
   */
  open: (content: ReactNode, options: OpenSheetOptions) => void
  /** Closes the sheet and removes its history entry. */
  close: () => void
}

export const SheetContext = createContext<SheetApi | null>(null)

export function useSheet(): SheetApi {
  const api = useContext(SheetContext)
  if (!api) throw new Error('useSheet must be used inside <SheetProvider>')
  return api
}
