import { createContext, useContext } from 'react'
import type { LongStop } from './rest'
import type { EndedBy } from './rideLog'

/** The recording as its screen shows it. Never a speed (RK-150). */
export interface Recording {
  id: string
  startedAt: number
  /** Null while it records; after Stop: Save, Keep recording or Discard. */
  endedAt: number | null
  distanceM: number
  /** When nothing was recorded, in ms. */
  gaps: readonly (readonly [from: number, to: number])[]
  /** In the app: resting at a long stop since then (rest.ts), or null. */
  restingSince: number | null
  /** How long was stood at long stops up to a moment: never counted. */
  restedMs: (until: number) => number
  /** After Stop: long stops where the ride may really have ended. */
  longStops: readonly LongStop[]
  endedBy: EndedBy | null
  /** The last reading used, or null before the first one. */
  heardAt: number | null
  /** Standing still soon ends it: "Still riding?" */
  askStill: boolean
  gpsBlocked: boolean
  /** The Android app's recorder can't run: location is off, or another recording runs. */
  phoneProblem: 'gpsOff' | 'busy' | 'failed' | null
  /** Recording needs the screen on, and it may go off. Never so in the Android app. */
  screenMayGoOff: boolean
}

/** What became of the last ride, until the rider has seen it. */
export interface EndedRide {
  id: string
  /** The rider's setting when it started (RK-213). */
  stopAfterMin: number
  /** `later`: it waits on this phone for a network. */
  status: 'saving' | 'saved' | 'later' | 'refused' | 'tooShort'
  distanceM: number
  endedBy: EndedBy
}

export interface RecordingState {
  /** Read from the phone yet? */
  ready: boolean
  recording: Recording | null
  ended: EndedRide | null
  /** Goes up when the server has heard of a start or an end: riding mode changed with it. */
  told: number
  /** Finished rides that wait on this phone, and how many of them the server refused. */
  waiting: number
  refused: number
  start: (bikeId: string | null) => void
  stop: () => void
  /** After Stop; `ended` then says what became of it. */
  save: () => void
  keepRecording: () => void
  /** After Stop: the ride ended at this long stop, and what came after it is deleted. */
  endHere: (from: number) => Promise<void>
  discard: () => Promise<void>
  /** The rider has seen `ended`. */
  seen: () => void
  dropRefused: () => Promise<void>
  /** Sends what it can now; how many of the rider's rides are then still only on this phone. */
  sendUnsent: () => Promise<number>
  /** Signs out by choice or deletes the account (`work`); if it happened, the rides go too. */
  leave: <T>(work: () => Promise<T>, happened: (result: T) => boolean) => Promise<T>
}

const nothing = () => {}

export const RecordingContext = createContext<RecordingState>({
  ready: false,
  recording: null,
  ended: null,
  told: 0,
  waiting: 0,
  refused: 0,
  start: nothing,
  stop: nothing,
  save: nothing,
  keepRecording: nothing,
  endHere: () => Promise.resolve(),
  discard: () => Promise.resolve(),
  seen: nothing,
  dropRefused: () => Promise.resolve(),
  sendUnsent: () => Promise.resolve(0),
  leave: (work) => work(),
})

/** The rider's own recording (RecordingProvider). */
export function useRecording(): RecordingState {
  return useContext(RecordingContext)
}
