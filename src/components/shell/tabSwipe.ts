import { paths } from '../../app/paths'

/**
 * Swiping between the five main tabs (small-fixes batch F9, D84): the rules, kept apart from the
 * touch handling (useTabSwipe) so they can be tested on their own.
 */

/** The tab bar's order: a swipe moves to the neighbour in it, never round the ends. */
export const TAB_ORDER = [paths.home, paths.quest, paths.ride, paths.map, paths.pitstop] as const

/** A swipe is at least this long sideways… */
export const SWIPE_MIN_PX = 60
/** …and at least this many times longer sideways than up or down. */
export const SWIPE_RATIO = 2
/** Swipes starting this close to the screen's left or right edge are the phone's (Back). */
export const EDGE_PX = 20

/** '/quest/' and '/quest' are the same screen. */
const normalise = (pathname: string) => pathname.replace(/\/+$/, '') || '/'

/** The tab this page is, or -1 for any other page (a quest, Settings, a chat…). */
export function tabIndex(pathname: string): number {
  return (TAB_ORDER as readonly string[]).indexOf(normalise(pathname))
}

/** Whether a touch that starts here may become a tab swipe at all (not at the screen's edges). */
export function startsAwayFromEdges(x: number, width: number): boolean {
  return x >= EDGE_PX && x <= width - EDGE_PX
}

/**
 * Where a finished touch goes: the tab to its side when it was a clear sideways swipe (left goes
 * to the next tab, right to the one before), or null.
 */
export function swipeTo(pathname: string, dx: number, dy: number): string | null {
  const index = tabIndex(pathname)
  if (index < 0) return null
  if (Math.abs(dx) < SWIPE_MIN_PX || Math.abs(dx) < SWIPE_RATIO * Math.abs(dy)) return null
  const next = index + (dx < 0 ? 1 : -1)
  return TAB_ORDER[next] ?? null
}

/** Elements that move sideways themselves: a touch starting in one is theirs, not a tab swipe. */
const SIDEWAYS_SELECTOR = [
  '[data-no-tab-swipe]',
  '.maplibregl-map',
  '.chips',
  'input[type="range"]',
  '[role="slider"]',
  'textarea',
  'input',
  'select',
].join(', ')

/**
 * Whether the touch starts on something that scrolls or drags sideways, between the touched
 * element and the screen: the map, a photo gallery or horizontal list that overflows, a slider,
 * a chip row, a text field.
 */
export function startsOnSideways(target: Element | null, root: Element): boolean {
  for (let el = target; el && el !== root; el = el.parentElement) {
    if (el.matches(SIDEWAYS_SELECTOR)) return true
    const overflow = getComputedStyle(el).overflowX
    if ((overflow === 'auto' || overflow === 'scroll') && el.scrollWidth > el.clientWidth) {
      return true
    }
  }
  return false
}
