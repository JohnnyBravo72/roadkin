import { createContext, useContext } from 'react'
import type { Riding } from '../../lib/api/riding'

export interface RidingState {
  /** Riding mode now, or null: off, or not known yet. */
  riding: Riding | null
  /** Riding, as far as this phone knows: riding mode, or a recording that runs. */
  on: boolean
  /** Both resolve to whether the server did it. */
  start: () => Promise<boolean>
  end: () => Promise<boolean>
}

const nothing = () => Promise.resolve(false)

export const RidingContext = createContext<RidingState>({
  riding: null,
  on: false,
  start: nothing,
  end: nothing,
})

/** The rider's own riding mode (RidingProvider). */
export function useRiding(): RidingState {
  return useContext(RidingContext)
}
