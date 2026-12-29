import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useToast } from '../../components/toast/toastContext'
import { forgetSavedRoute, mySavedRouteIds, saveRouteForMe } from '../../lib/api/routes'
import { peekKept, putKept } from '../../lib/kept/kept'

const KEY = 'saved-routes:ids'

/**
 * Which routes the signed-in rider saved, and Save or take off the list (RK-044): the button
 * changes at once and goes back if the database says no. A guest has none (null while loading).
 */
export function useSavedRoutes(signedIn: boolean) {
  const { t } = useTranslation()
  const toast = useToast()
  const [ids, setIds] = useState<Set<string> | null>(() => {
    const kept = signedIn ? peekKept<string[]>(KEY) : undefined
    return kept ? new Set(kept) : null
  })

  useEffect(() => {
    if (!signedIn) return
    let current = true
    void mySavedRouteIds().then((result) => {
      if (current) setIds((last) => (result.ok ? result.value : (last ?? new Set())))
    })
    return () => {
      current = false
    }
  }, [signedIn])

  useEffect(() => {
    if (signedIn && ids) putKept(KEY, 'visit', [...ids])
  }, [signedIn, ids])

  const toggle = useCallback(
    async (routeId: string) => {
      const saving = !(ids?.has(routeId) ?? false)
      const flip = (on: boolean) =>
        setIds((last) => {
          const next = new Set(last ?? [])
          if (on) next.add(routeId)
          else next.delete(routeId)
          return next
        })
      flip(saving)
      const result = saving ? await saveRouteForMe(routeId) : await forgetSavedRoute(routeId)
      if (!result.ok) {
        flip(!saving)
        toast(t('routes.saveFailed'), { icon: 'alert' })
        return
      }
      toast(t(saving ? 'routes.savedToast' : 'routes.removedToast'), {
        icon: saving ? 'check' : 'x',
      })
    },
    [ids, t, toast],
  )

  return { ids: signedIn ? ids : new Set<string>(), toggle }
}
