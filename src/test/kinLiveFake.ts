/**
 * Stands in for src/lib/api/kinLive.ts in every unit test (src/test/setup.ts): no test reaches
 * Realtime. `fireKinChange()` plays the database's 'kin' broadcast for whoever is watching.
 */
const watchers = new Map<() => void, string>()

export function watchKinChanges(riderId: string, onChange: () => void): () => void {
  watchers.set(onChange, riderId)
  return () => {
    watchers.delete(onChange)
  }
}

/** The broadcast to a rider (default: everyone watching). */
export function fireKinChange(riderId?: string) {
  for (const [onChange, watched] of watchers) {
    if (!riderId || watched === riderId) onChange()
  }
}

/** The riders being watched now. */
export function watchedRiders(): string[] {
  return [...watchers.values()]
}
