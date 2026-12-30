import { useSyncExternalStore } from 'react'

/** The rider's profile was changed outside the screen that shows it (the name, in Ask once). */
let version = 0
const listeners = new Set<() => void>()

export function profileChanged(): void {
  version += 1
  listeners.forEach((listener) => listener())
}

export function useProfileVersion(): number {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => version,
  )
}
