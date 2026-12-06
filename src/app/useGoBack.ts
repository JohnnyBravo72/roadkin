import { useCallback } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { readHistoryIndex, type NavDirectionState } from './navDirection'
import { paths } from './paths'

/**
 * In-app back: the previous screen, exactly like the phone's back gesture.
 * When there is no app screen behind this one (the app was opened directly here),
 * go to `fallback` instead (Home unless the screen has a parent, e.g. Settings), still sliding
 * backwards, without adding history.
 */
export function useGoBack(fallback: string = paths.home) {
  const navigate = useNavigate()
  const { key } = useLocation()

  return useCallback(() => {
    // Browser: entries are numbered from 0 for the one the app was opened on.
    // Memory router (tests): no index, so use the first entry's key, 'default'.
    const index = readHistoryIndex()
    const canGoBack = index !== null ? index > 0 : key !== 'default'

    if (canGoBack) {
      void navigate(-1)
    } else {
      const state: NavDirectionState = { navDirection: 'back' }
      void navigate(fallback, { replace: true, state })
    }
  }, [fallback, key, navigate])
}
