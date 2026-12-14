import type { RideOut } from '../../lib/api/rideOuts'

/**
 * What a ride's leader may still do, by the clock (the database decides again on every call;
 * supabase/migrations/*_ride_out_writes.sql): edit, cancel and answer requests until departure,
 * move the meeting point until 12 hours after it.
 */

/** How long after departure the meeting point can still be moved. */
export const MOVE_AFTER_DEPARTURE_MS = 12 * 60 * 60_000

/** The ride has left. */
export function hasLeft(ride: RideOut, now: number): boolean {
  return Date.parse(ride.departsAt) <= now
}

/** It can still be edited or cancelled, and its requests answered. */
export function isUpcoming(ride: RideOut, now: number): boolean {
  return !ride.cancelled && !hasLeft(ride, now)
}

/** Its meeting point can still be moved. */
export function canMoveMeeting(ride: RideOut, now: number): boolean {
  return !ride.cancelled && Date.parse(ride.departsAt) + MOVE_AFTER_DEPARTURE_MS > now
}

/** A joined rider hasn't yet seen the latest change of time or meeting point. */
export function planChangedForMe(ride: RideOut): boolean {
  return (
    ride.myRole === 'joined' &&
    !ride.cancelled &&
    ride.planChangedAt !== null &&
    ride.myPlanConfirmedAt === null
  )
}
