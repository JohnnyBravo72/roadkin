import { createContext, useContext } from 'react'

/** How many times the rider's Friends lists changed elsewhere since the app opened. */
export const KinLiveContext = createContext(0)

/** Changes when the Friends lists should be asked for again (0 outside the provider). */
export function useKinVersion(): number {
  return useContext(KinLiveContext)
}
