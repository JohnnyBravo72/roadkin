import { supabase } from '../supabase'

/**
 * What changed: the rider's Friends lists, the ride-outs they lead, joined or asked to join,
 * their inbox, their own riding mode, one of their chats, or an SOS they sent or were sent.
 */
export type LiveTopic = 'kin' | 'ride' | 'inbox' | 'riding' | 'chat' | 'sos'

export interface RiderLiveHandlers {
  /** The database says something changed. It never says what. */
  onSignal: (topic: LiveTopic) => void
  /** Listening now: the first time, or again after a lost connection. */
  onJoined: () => void
  /** Not listening: what happens meanwhile isn't heard. */
  onLost: () => void
}

/** How long to wait before opening a closed channel again: the 1st time, the 2nd, … then the last. */
export const REOPEN_DELAYS_MS = [1000, 2000, 5000, 10_000, 30_000] as const
/** A channel that stayed open this long was fine: the next time starts at the first delay again. */
export const STEADY_MS = 60_000

/**
 * The signed-in rider's live channel (supabase/migrations/*_kin_live.sql, *_ride_outs_live.sql and
 * *_notifications.sql, *_group_chat.sql, docs/ARCHITECTURE.md §5). The database sends an empty
 * private broadcast, event 'kin', 'ride', 'inbox', 'riding', 'chat' or 'sos' (*_sos_friends.sql),
 * to the rider's own topic (rider:<id>); only that rider may join it. The broadcast carries
 * nothing: the app asks the functions again, which apply every rule. Nobody is told that a friend
 * request was declined or that they were blocked; a rider taken off a ride gets the same signal
 * whether the leader removed or blocked them.
 *
 * After a lost connection the library joins the channel again by itself. Not after the server
 * closed the channel, which it does when the rider's sign-in token runs out (an hour) before a
 * sleeping phone or computer could send a new one: then the library forgets the channel, though
 * its connection comes back. So a closed channel is opened again here, with a fresh token.
 */
export function watchRider(riderId: string, handlers: RiderLiveHandlers): () => void {
  const client = supabase()
  let stopped = false
  let leave = () => {}
  let timer: number | undefined
  let tries = 0
  let joinedAt: number | null = null

  function open() {
    const channel = client.channel(`rider:${riderId}`, { config: { private: true } })
    let closed = false
    leave = () => void client.removeChannel(channel)
    channel
      .on('broadcast', { event: 'kin' }, () => handlers.onSignal('kin'))
      .on('broadcast', { event: 'ride' }, () => handlers.onSignal('ride'))
      .on('broadcast', { event: 'inbox' }, () => handlers.onSignal('inbox'))
      .on('broadcast', { event: 'riding' }, () => handlers.onSignal('riding'))
      .on('broadcast', { event: 'chat' }, () => handlers.onSignal('chat'))
      .on('broadcast', { event: 'sos' }, () => handlers.onSignal('sos'))
      .subscribe((status) => {
        if (stopped || closed) return
        if (status === 'SUBSCRIBED') {
          joinedAt = Date.now()
          handlers.onJoined()
          return
        }
        handlers.onLost()
        if (status !== 'CLOSED') return
        closed = true
        leave = () => {}
        reopen()
      })
  }

  function reopen() {
    if (joinedAt !== null && Date.now() - joinedAt >= STEADY_MS) tries = 0
    joinedAt = null
    const delay = REOPEN_DELAYS_MS[Math.min(tries, REOPEN_DELAYS_MS.length - 1)]
    tries += 1
    timer = window.setTimeout(() => {
      // Asks for the session, which gets a new token when the old one has run out. Without a
      // network that fails: the library then tries again until it is let in.
      void client.realtime
        .setAuth()
        .catch(() => {})
        .then(() => {
          if (!stopped) open()
        })
    }, delay)
  }

  open()
  return () => {
    stopped = true
    window.clearTimeout(timer)
    leave()
  }
}
