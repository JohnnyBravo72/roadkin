import { useEffect, type RefObject } from 'react'
import { useLocation, useNavigate } from 'react-router'
import type { NavDirectionState } from '../../app/navDirection'
import { prefersReducedMotion } from '../../lib/motion'
import { startsAwayFromEdges, startsOnSideways, swipeTo, tabIndex } from './tabSwipe'

/** A screen that scrolled more than this during the touch was scrolled, not swiped. */
const SCROLLED_PX = 8

/**
 * A clear sideways swipe on one of the five main tabs moves to the tab beside it, in the tab
 * bar's order (small-fixes batch F9, D84). The listeners are passive and never cancel anything,
 * so vertical scrolling and everything that moves sideways by itself keep working; the SOS pill
 * and the sheets are outside `root`. Swiping onto Ride only opens the tab.
 */
export function useTabSwipe(root: RefObject<HTMLElement | null>, enabled: boolean) {
  const navigate = useNavigate()
  const { pathname } = useLocation()

  useEffect(() => {
    const area = root.current
    if (!area || !enabled || tabIndex(pathname) < 0) return
    let start: { x: number; y: number; id: number; top: number } | null = null
    const scrollTop = () => area.querySelector('.screen')?.scrollTop ?? 0

    function onStart(event: TouchEvent) {
      start = null
      if (event.touches.length !== 1) return
      const touch = event.touches[0]
      if (!startsAwayFromEdges(touch.clientX, window.innerWidth)) return
      if (startsOnSideways(event.target instanceof Element ? event.target : null, area!)) return
      start = { x: touch.clientX, y: touch.clientY, id: touch.identifier, top: scrollTop() }
    }
    function onMove(event: TouchEvent) {
      if (event.touches.length > 1) start = null
    }
    function onEnd(event: TouchEvent) {
      const began = start
      start = null
      if (!began) return
      const touch = [...event.changedTouches].find((t) => t.identifier === began.id)
      if (!touch || Math.abs(scrollTop() - began.top) > SCROLLED_PX) return
      const dx = touch.clientX - began.x
      const to = swipeTo(pathname, dx, touch.clientY - began.y)
      if (!to) return
      const state: NavDirectionState = {
        navDirection: prefersReducedMotion() ? 'none' : dx < 0 ? 'forward' : 'back',
      }
      void navigate(to, { state })
    }
    function onCancel() {
      start = null
    }

    area.addEventListener('touchstart', onStart, { passive: true })
    area.addEventListener('touchmove', onMove, { passive: true })
    area.addEventListener('touchend', onEnd, { passive: true })
    area.addEventListener('touchcancel', onCancel, { passive: true })
    return () => {
      area.removeEventListener('touchstart', onStart)
      area.removeEventListener('touchmove', onMove)
      area.removeEventListener('touchend', onEnd)
      area.removeEventListener('touchcancel', onCancel)
    }
  }, [root, enabled, pathname, navigate])
}
