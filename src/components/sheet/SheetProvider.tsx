import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import { BottomSheet } from './BottomSheet'
import { SheetContext, type OpenSheetOptions } from './sheetContext'

interface SheetState {
  content: ReactNode
  label: string
  /** The screen the sheet was opened on, or null when closed. Leaving that screen closes it. */
  openOn: string | null
}

/**
 * One shared bottom sheet for the whole app, like the prototype. While it is open,
 * everything else (screen, tab bar, SOS) is inert: no focus, no taps, hidden from screen readers.
 */
export function SheetProvider({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  const [sheet, setSheet] = useState<SheetState>({ content: null, label: '', openOn: null })

  const open = useCallback(
    (content: ReactNode, options: OpenSheetOptions) => {
      setSheet({ content, label: options.label, openOn: pathname })
    },
    [pathname],
  )
  const close = useCallback(() => {
    setSheet((s) => (s.openOn === null ? s : { ...s, openOn: null }))
  }, [])
  // After the slide-down animation: unmount the content so it can't keep timers running.
  const clear = useCallback(() => {
    setSheet((s) => ({ ...s, content: null, openOn: null }))
  }, [])

  const isOpen = sheet.openOn !== null && sheet.openOn === pathname
  const api = useMemo(() => ({ open, close }), [open, close])

  return (
    <SheetContext value={api}>
      <div className="sheet-host" inert={isOpen}>
        {children}
      </div>
      <BottomSheet open={isOpen} label={sheet.label} onClose={close} onClosed={clear}>
        {sheet.content}
      </BottomSheet>
    </SheetContext>
  )
}
