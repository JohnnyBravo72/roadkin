import { useSyncExternalStore } from 'react'

/**
 * Home's next steps for a new rider (project owner, 30 Dec 2026): a first quest, and inviting a
 * friend. Each goes away once done or hidden. Which ones are over is kept on this phone, by rider;
 * a quest started or a friend made ends them on any phone, because Home looks at those too.
 */
export type FirstStep = 'quest' | 'invite'

export const FIRST_STEPS_KEY = 'roadkin.firstSteps'

const listeners = new Set<() => void>()

function stored(): string {
  try {
    return localStorage.getItem(FIRST_STEPS_KEY) ?? ''
  } catch {
    return ''
  }
}

/** The steps that are over, from what is stored: "<rider id>:quest,invite". */
function overFor(raw: string, riderId: string): FirstStep[] {
  const [rider, steps = ''] = raw.split(':')
  return rider === riderId
    ? steps.split(',').filter((step): step is FirstStep => step === 'quest' || step === 'invite')
    : []
}

export function endFirstStep(riderId: string, step: FirstStep): void {
  const over = new Set([...overFor(stored(), riderId), step])
  try {
    localStorage.setItem(FIRST_STEPS_KEY, `${riderId}:${[...over].join(',')}`)
  } catch {
    // Without storage it comes back next time, which is fine.
  }
  listeners.forEach((listener) => listener())
}

/** The steps this rider is done with on this phone. */
export function useFirstStepsOver(riderId: string): FirstStep[] {
  const raw = useSyncExternalStore((listener) => {
    listeners.add(listener)
    return () => listeners.delete(listener)
  }, stored)
  return overFor(raw, riderId)
}
