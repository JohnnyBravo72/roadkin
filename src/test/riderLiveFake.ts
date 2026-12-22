import type { LiveTopic, RiderLiveHandlers } from '../lib/api/riderLive'

/**
 * Stands in for src/lib/api/riderLive.ts in every unit test (src/test/setup.ts): no test reaches
 * Realtime. `fireKinChange()`, `fireRideChange()` and `fireInboxChange()` play the database's broadcasts for whoever is
 * watching; `fireJoined()` and `fireLost()` the channel.
 */
const watchers = new Map<RiderLiveHandlers, string>()

export function watchRider(riderId: string, handlers: RiderLiveHandlers): () => void {
  watchers.set(handlers, riderId)
  return () => {
    watchers.delete(handlers)
  }
}

function signal(topic: LiveTopic, riderId?: string) {
  for (const [handlers, watched] of watchers) {
    if (!riderId || watched === riderId) handlers.onSignal(topic)
  }
}

/** The 'kin' broadcast to a rider (default: everyone watching). */
export const fireKinChange = (riderId?: string) => signal('kin', riderId)

/** The 'ride' broadcast to a rider (default: everyone watching). */
export const fireRideChange = (riderId?: string) => signal('ride', riderId)

/** The 'inbox' broadcast to a rider (default: everyone watching). */
export const fireInboxChange = (riderId?: string) => signal('inbox', riderId)

/** The 'riding' broadcast to a rider (default: everyone watching). */
export const fireRidingChange = (riderId?: string) => signal('riding', riderId)
/** The 'chat' broadcast to a rider (default: everyone watching). */
export const fireChatChange = (riderId?: string) => signal('chat', riderId)
/** The 'sos' broadcast to a rider (default: everyone watching). */
export const fireSosChange = (riderId?: string) => signal('sos', riderId)

/** The channel was joined (again). */
export function fireJoined() {
  for (const handlers of watchers.keys()) handlers.onJoined()
}

/** The channel was lost. */
export function fireLost() {
  for (const handlers of watchers.keys()) handlers.onLost()
}

/** The riders being watched now. */
export function watchedRiders(): string[] {
  return [...watchers.values()]
}
