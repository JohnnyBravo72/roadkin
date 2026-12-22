import { createContext, useContext, useState } from 'react'

export interface LiveVersions {
  /** How many times the rider's Friends lists were due to be read again since the app opened. */
  kin: number
  /** The same for their ride-outs. */
  ride: number
  /** The same for their inbox. */
  inbox: number
  /** The same for their riding mode. */
  riding: number
  /** The same for their chats. */
  chat: number
  /** The same for an SOS they sent or were sent (M6 task 6). */
  sos: number
  /** When that last happened (0: not yet). */
  at: number
}

export const LiveContext = createContext<LiveVersions>({
  kin: 0,
  ride: 0,
  inbox: 0,
  riding: 0,
  chat: 0,
  sos: 0,
  at: 0,
})

/** Changes when the Friends lists should be asked for again (0 outside the provider). */
export function useKinVersion(): number {
  return useContext(LiveContext).kin
}

/** Changes when the rider's ride-outs should be asked for again (0 outside the provider). */
export function useRideVersion(): number {
  return useContext(LiveContext).ride
}

/** Changes when the rider's inbox should be asked for again (0 outside the provider). */
export function useInboxVersion(): number {
  return useContext(LiveContext).inbox
}

/** Changes when the rider's riding mode should be asked for again (0 outside the provider). */
export function useRidingVersion(): number {
  return useContext(LiveContext).riding
}

/** Changes when the rider's chats should be asked for again (0 outside the provider). */
export function useChatVersion(): number {
  return useContext(LiveContext).chat
}

/**
 * The time a screen counts from ("Tomorrow", whether a ride has left): when it opened, or when
 * the app last came back or heard of a change. A phone that slept overnight says "Today".
 */
export function useLiveNow(): number {
  const { at } = useContext(LiveContext)
  const [opened] = useState(() => Date.now())
  return Math.max(opened, at)
}

/** Changes when an SOS the rider sent or was sent should be asked for again (0 outside the provider). */
export function useSosVersion(): number {
  return useContext(LiveContext).sos
}
