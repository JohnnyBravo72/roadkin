import { useSyncExternalStore } from 'react'

/**
 * Holding the "A new version of RoadKin is ready" card back during a ride (M6 task 4, M8 task 3):
 * in riding mode only safety alerts interrupt, and a Reload would end a recording. Whatever rides
 * holds the card while it does; the card shows once nothing holds it any more. The app keeps
 * looking for updates meanwhile, and never reloads by itself. Today the recording test page
 * holds it while a run is open; riding mode (M6) and Record (M8) will too.
 */

const holders = new Set<symbol>()
const listeners = new Set<() => void>()

function changed() {
  listeners.forEach((listener) => listener())
}

/** Holds the card back until the returned function is called (safe to call more than once). */
export function holdUpdatePrompt(): () => void {
  const token = Symbol('update hold')
  holders.add(token)
  changed()
  return () => {
    if (holders.delete(token)) changed()
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

const isHeld = () => holders.size > 0

/** Whether anything holds the card back right now. */
export function useUpdatePromptHeld(): boolean {
  return useSyncExternalStore(subscribe, isHeld, () => false)
}
