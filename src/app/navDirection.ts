import type { DataRouter, NavigationType } from 'react-router'

/**
 * Which way the screen that is arriving should slide in.
 * - forward: tapped a link or tab (slides in from the right)
 * - back: in-app back button or the browser / Android back gesture (slides in from the left)
 * - none: first load, no animation
 */
export type NavDirection = 'forward' | 'back' | 'none'

type HistoryAction = `${NavigationType}` // 'POP' | 'PUSH' | 'REPLACE'

/** Pass `{ state: { navDirection: 'back' } }` to navigate() to choose the slide of a push/replace. */
export interface NavDirectionState {
  navDirection?: NavDirection
}

/**
 * Direction of one navigation.
 * - PUSH / REPLACE: forward, unless the navigation carries a hint (e.g. Back's fallback to Home).
 * - POP (browser back/forward, history.go): compares positions in this tab's history, so it is
 *   right even for entries created before a reload. Hints are ignored: they stay in history state.
 */
export function navDirectionFor(
  action: HistoryAction,
  from: number | null,
  to: number | null,
  hint?: NavDirection,
): NavDirection {
  if (action !== 'POP') return hint ?? 'forward'
  if (from === null || to === null) return 'back' // position unknown: a pop is almost always back
  return to < from ? 'back' : to > from ? 'forward' : 'none'
}

/**
 * Position of the current entry in this tab's history: React Router stores it as
 * history.state.idx (0 for the entry the app was opened on, +1 per push, kept on replace and
 * across reloads). Null when unavailable, e.g. with a memory router in tests.
 */
export function readHistoryIndex(): number | null {
  const idx = (window.history.state as { idx?: unknown } | null)?.idx
  return typeof idx === 'number' ? idx : null
}

let direction: NavDirection = 'none'

/** Direction of the most recent navigation. Read once when a screen mounts. */
export function getNavDirection(): NavDirection {
  return direction
}

/**
 * Follows the router's history. Call it right after creating the router: subscribers run in the
 * order they were added and RouterProvider renders in a transition afterwards, so the direction
 * is always up to date before the next screen renders.
 */
export function trackNavDirection(
  router: Pick<DataRouter, 'state' | 'subscribe'>,
  readIndex: () => number | null = readHistoryIndex,
): () => void {
  direction = 'none'
  let lastKey = router.state.location.key
  let lastIndex = readIndex()

  return router.subscribe((state) => {
    if (state.location.key === lastKey) return // not a navigation (e.g. loading state)
    const index = readIndex()
    const hint = (state.location.state as NavDirectionState | null)?.navDirection
    direction = navDirectionFor(state.historyAction, lastIndex, index, hint)
    lastKey = state.location.key
    lastIndex = index
  })
}
