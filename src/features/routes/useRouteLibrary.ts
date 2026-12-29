import type { KinErrorKey } from '../../lib/api/kin'
import { publishedRoutes, type RouteCard } from '../../lib/api/routes'
import { peekKept } from '../../lib/kept/kept'
import { useKept } from '../../lib/kept/useKept'

const KEY = 'routes'

/** The library, newest first, as last loaded at once, then asked again. */
export function useRouteLibrary() {
  return useKept<RouteCard[], KinErrorKey>(KEY, 'public', publishedRoutes)
}

/** A route's card from the library the phone has: its name and cover while its page loads. */
export function keptRouteCard(id: string): RouteCard | undefined {
  return peekKept<RouteCard[]>(KEY)?.find((route) => route.id === id)
}
