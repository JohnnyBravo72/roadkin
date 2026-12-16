import { supabase } from '../supabase'

/** What changed: the rider's Friends lists, or the ride-outs they lead, joined or asked to join. */
export type LiveTopic = 'kin' | 'ride'

export interface RiderLiveHandlers {
  /** The database says something changed. It never says what. */
  onSignal: (topic: LiveTopic) => void
  /** Listening now: the first time, or again after a lost connection. */
  onJoined: () => void
  /** Not listening: what happens meanwhile isn't heard. */
  onLost: () => void
}

/**
 * The signed-in rider's live channel (supabase/migrations/*_kin_live.sql and *_ride_outs_live.sql,
 * docs/ARCHITECTURE.md §5). The database sends an empty private broadcast, event 'kin' or 'ride',
 * to the rider's own topic (rider:<id>); only that rider may join it. The broadcast carries
 * nothing: the app asks the functions again, which apply every rule. Nobody is told that a friend
 * request was declined or that they were blocked; a rider taken off a ride gets the same signal
 * whether the leader removed or blocked them.
 */
export function watchRider(riderId: string, handlers: RiderLiveHandlers): () => void {
  const client = supabase()
  const channel = client.channel(`rider:${riderId}`, { config: { private: true } })
  let stopped = false
  channel
    .on('broadcast', { event: 'kin' }, () => handlers.onSignal('kin'))
    .on('broadcast', { event: 'ride' }, () => handlers.onSignal('ride'))
    .subscribe((status) => {
      if (stopped) return
      if (status === 'SUBSCRIBED') handlers.onJoined()
      else handlers.onLost()
    })
  return () => {
    stopped = true
    void client.removeChannel(channel)
  }
}
