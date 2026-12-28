import type { CheckpointState } from '../../lib/api/checkins'
import type { LngLat } from '../map/mapStyle'
import { kmBetween } from './distance'

type States = Record<string, CheckpointState> | undefined
interface Stop {
  id: string
  lng: number
  lat: number
}

/** Checked in, or waiting for a check. A stop whose photo never arrived isn't, nor a rejected one. */
export const isDone = (states: States, id: string) =>
  states?.[id] === 'done' || states?.[id] === 'checking'

/**
 * The one stop a quest's page shows as next (D90): the first one left in the quest's order. In a
 * quest in any order, the stop the rider picked on the map; else, once they have started, the
 * nearest one left to where they are (without a position, the first one left). None once all are
 * done.
 */
export function nextStop<T extends Stop>(
  stops: T[],
  {
    states,
    inOrder,
    started,
    picked,
    phone,
  }: {
    states: States
    inOrder: boolean
    started: boolean
    picked: string | null
    phone: LngLat | null
  },
): T | null {
  const left = stops.filter((stop) => !isDone(states, stop.id))
  if (left.length === 0) return null
  if (inOrder) return left[0]
  const chosen = left.find((stop) => stop.id === picked)
  if (chosen) return chosen
  if (!started || !phone) return left[0]
  const away = (stop: T) => kmBetween(phone, [stop.lng, stop.lat])
  return left.reduce((best, stop) => (away(stop) < away(best) ? stop : best))
}

let arrived: string | null = null

/** A check-in just finished: the quest's page opens at the next stop's card. */
export function setCheckedIn(questId: string) {
  arrived = questId
}

/** Whether the rider comes from a check-in at this quest; asked once. */
export function takeCheckedIn(questId: string): boolean {
  const here = arrived === questId
  arrived = null
  return here
}
