import { supabase } from '../supabase'

/** The rider's place on a ride: they lead it, or their member row's status. */
export type RideStanding = 'leader' | 'requested' | 'joined' | 'declined' | 'left'

const STANDINGS: readonly RideStanding[] = ['leader', 'requested', 'joined', 'declined', 'left']

/**
 * Where the rider stands on one of their rides now (my_ride_states). Once they were declined or
 * taken off (also by a block), or left a ride they can't see any more, only the id and the
 * standing are left.
 */
export interface RideState {
  id: string
  standing: RideStanding
  destination: string | null
  departsAt: string | null
  cancelled: boolean
  /** When the time or the meeting point last changed. */
  planChangedAt: string | null
  /** On a ride they lead, the riders (ids only) who ask, who joined, and whom they declined. */
  asking: string[]
  joined: string[]
  declined: string[]
}

/** The rider's rides until 12 hours after departure, or null when the question failed. */
export async function myRideStates(): Promise<RideState[] | null> {
  try {
    const { data, error } = await supabase().rpc('my_ride_states')
    if (error) return null
    return (data ?? []).flatMap((row): RideState[] =>
      row.ride_id && STANDINGS.includes(row.my_status as RideStanding)
        ? [
            {
              id: row.ride_id,
              standing: row.my_status as RideStanding,
              // The generated types don't know that these can be null.
              destination: (row.destination_name as string | null) ?? null,
              departsAt: (row.departs_at as string | null) ?? null,
              cancelled: row.cancelled === true,
              planChangedAt: (row.plan_changed_at as string | null) ?? null,
              asking: row.asking ?? [],
              joined: row.joined ?? [],
              declined: row.declined ?? [],
            },
          ]
        : [],
    )
  } catch {
    return null
  }
}
