import type { KinErrorKey } from '../../lib/api/kin'
import {
  topBikers,
  topQuests,
  topRoutes,
  type TopBiker,
  type TopQuest,
  type TopRoute,
} from '../../lib/api/top'
import { useKept } from '../../lib/kept/useKept'

/** Top's lists, as last loaded at once, then asked again. Null asks nothing. */
export const useTopQuests = (ask = true) =>
  useKept<TopQuest[], KinErrorKey>(ask ? 'top:quests' : null, 'public', topQuests)

export const useTopRoutes = (ask = true) =>
  useKept<TopRoute[], KinErrorKey>(ask ? 'top:routes' : null, 'public', topRoutes)

/** The rider and their friends: never on the phone, only while the app is open. */
export const useTopBikers = (ask = true) =>
  useKept<TopBiker[], KinErrorKey>(ask ? 'top:riders' : null, 'visit', topBikers)
