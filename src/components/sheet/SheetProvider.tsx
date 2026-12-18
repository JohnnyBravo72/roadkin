import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { BottomSheet } from './BottomSheet'
import { SheetContext, type OpenSheetOptions } from './sheetContext'
import { sheetIdOf, withSheetId } from './sheetHistory'

interface SheetState {
  /** Marks the sheet's history entry; null when no sheet is mounted. */
  id: string | null
  content: ReactNode
  /** How often the content of this open sheet was replaced (e.g. SOS confirm → SOS). */
  swaps: number
  label: string
  /** The sheet takes its full height (OpenSheetOptions.fill). */
  fill: boolean
  /** The screen the sheet was opened on, or null once it is closing. */
  openOn: string | null
}

const NO_SHEET: SheetState = {
  id: null,
  content: null,
  swaps: 0,
  label: '',
  fill: false,
  openOn: null,
}

/**
 * One shared bottom sheet for the whole app, like the prototype. While it is open,
 * everything else (screen, tab bar, SOS) is inert: no focus, no taps, hidden from screen readers.
 *
 * An open sheet has its own history entry at the same address, so the browser back button and
 * the Android back gesture close the sheet and stay on the screen. Closing it any other way
 * steps back off that entry, so the next Back leaves the screen as usual.
 */
export function SheetProvider({ children }: { children: ReactNode }) {
  const location = useLocation()
  const navigate = useNavigate()
  const [sheet, setSheet] = useState<SheetState>(NO_SHEET)
  const count = useRef(0)

  const entryId = sheetIdOf(location.state)
  // Open only on its own screen and its own history entry: Back (or leaving) closes it.
  const isOpen = sheet.id !== null && sheet.openOn === location.pathname && entryId === sheet.id

  // Step back off the current (sheet) history entry, at most once per entry.
  const leftEntry = useRef<string | null>(null)
  const leaveEntry = useCallback(() => {
    if (leftEntry.current === location.key) return
    leftEntry.current = location.key
    void navigate(-1)
  }, [location.key, navigate])

  // A sheet opened while a close is still stepping back off the old sheet's history entry
  // would be undone by that step (its entry is the one that step leaves). It waits for the
  // step to land instead, then opens. Waiting is state, not a ref: setting it re-renders, so
  // the check below always runs again with the current location.
  const [pendingOpen, setPendingOpen] = useState<{
    content: ReactNode
    options: OpenSheetOptions
  } | null>(null)

  const open = useCallback(
    (content: ReactNode, options: OpenSheetOptions) => {
      if (isOpen) {
        // Swap the content of the open sheet; it keeps its history entry.
        setSheet((s) => ({
          ...s,
          content,
          swaps: s.swaps + 1,
          label: options.label,
          fill: options.fill ?? false,
        }))
        return
      }
      if (leftEntry.current === location.key) {
        setPendingOpen({ content, options })
        return
      }
      count.current += 1
      const id = `${Date.now().toString(36)}-${count.current}`
      setSheet({
        id,
        content,
        swaps: 0,
        label: options.label,
        fill: options.fill ?? false,
        openOn: location.pathname,
      })
      void navigate(
        { pathname: location.pathname, search: location.search, hash: location.hash },
        { state: withSheetId(location.state, id) },
      )
    },
    [isOpen, location, navigate],
  )

  const close = useCallback(() => {
    if (!isOpen) return
    setSheet((s) => ({ ...s, openOn: null }))
    leaveEntry()
  }, [isOpen, leaveEntry])

  // The sheet most recently shown. After the slide-down animation only that one is cleared
  // (however it closed: close(), Back or leaving the screen), never a sheet opened in the
  // meantime whose history entry hasn't landed yet, so it doesn't count as open.
  const shownId = useRef<string | null>(null)
  useEffect(() => {
    if (isOpen) shownId.current = sheet.id
  }, [isOpen, sheet.id])

  // After the slide-down animation: unmount the content so it can't keep timers running.
  // Which sheet slid down is read when the animation ends, not inside the update: React may run
  // the update only after a sheet opened since has shown (it doesn't interrupt the router's
  // render for it), and by then that new sheet is the one most recently shown.
  const clear = useCallback(() => {
    const slidDown = shownId.current
    setSheet((s) => (s.id === slidDown ? { ...NO_SHEET, label: s.label, fill: s.fill } : s))
  }, [])

  // A sheet entry without a sheet (after a reload, or Forward onto a closed sheet):
  // step back off it, so Back never needs an extra press.
  useEffect(() => {
    if (entryId !== undefined && sheet.id === null) leaveEntry()
  }, [entryId, sheet.id, leaveEntry])

  // The step back has landed: open the sheet that was waiting for it.
  useEffect(() => {
    if (!pendingOpen || leftEntry.current === location.key) return
    setPendingOpen(null)
    open(pendingOpen.content, pendingOpen.options)
  }, [pendingOpen, location.key, open])

  const api = useMemo(() => ({ open, close }), [open, close])

  return (
    <SheetContext value={api}>
      <div className="sheet-host" inert={isOpen}>
        {children}
      </div>
      <BottomSheet
        open={isOpen}
        label={sheet.label}
        fill={sheet.fill}
        contentKey={`${sheet.id}:${sheet.swaps}`}
        onClose={close}
        onClosed={clear}
      >
        {/* Its own identity for every sheet and swap: content opened while the last one is still
            sliding down never takes over that one's state (a report's reason, a typed note). */}
        <Fragment key={`${sheet.id}:${sheet.swaps}`}>{sheet.content}</Fragment>
      </BottomSheet>
    </SheetContext>
  )
}
