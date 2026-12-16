import type { RidePoint } from '../../lib/api/rideOuts'
import { TOWNS, type Town } from './towns'

/** The town a ride starts in or near, as riders see it before they join (D73). */
export interface StartTown {
  town: string
  /** True: "Starts near Talsi". False: "Starts in Ogre". */
  near: boolean
}

/** A town further than this from the ride (from its edge) isn't shown. */
const FURTHEST_KM = 80
/** How much nearer a town outside Latvia must be: Kolka is near Talsi, not near Kuressaare. */
const ABROAD_KM = 10
/** How many towns the leader can choose from. */
const CHOICES = 5

const RAD = Math.PI / 180

/**
 * The middle of the 2 km cell a pin is in, like the database's private.meeting_area: what whoever
 * can see a ride may know of its meeting point. The town is worked out from it, never from the
 * pin, so it gives nothing away.
 */
export function meetingArea([lng, lat]: RidePoint): RidePoint {
  const bandLat = Math.min(Math.max((Math.floor(lat / 0.018) + 0.5) * 0.018, -89.991), 89.991)
  const step = 0.018 / Math.max(Math.cos(bandLat * RAD), 0.05)
  const cellLng = (Math.floor((lng + 180) / step) + 0.5) * step - 180
  const round = (value: number) => Math.round(value * 1e6) / 1e6
  return [round(Math.min(Math.max(cellLng, -180), 180)), round(bandLat)]
}

/** Kilometres between two points on a sphere, with the database's formula. */
function km([lng, lat]: RidePoint, [, , townLat, townLng]: Town): number {
  const h =
    Math.sin(((townLat - lat) * RAD) / 2) ** 2 +
    Math.cos(lat * RAD) * Math.cos(townLat * RAD) * Math.sin(((townLng - lng) * RAD) / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(Math.min(1, h)))
}

/**
 * The towns a ride meeting at this pin can show, the best first (at most five): the town it is in,
 * then the nearest ones. The same rule as the database's private.start_town_at, which has the last
 * word when the ride is saved.
 * - In: the area's middle is within the town's radius. Within several (Mārupe lies inside Rīga's
 *   circle), the town whose middle is nearest for its size comes first.
 * - Near: by the distance to the town's edge, Latvian towns first when it is close.
 * Empty when no town is within reach.
 */
export function startTowns(pin: RidePoint): StartTown[] {
  const area = meetingArea(pin)
  return TOWNS.map((town) => {
    const [country, name, , , radius] = town
    const away = km(area, town)
    const near = away > radius
    return {
      town: name,
      near,
      beyond: away - radius,
      rank: near ? away - radius + (country === 'LV' ? 0 : ABROAD_KM) : away / radius,
    }
  })
    .filter((town) => town.beyond <= FURTHEST_KM)
    .sort((a, b) => Number(a.near) - Number(b.near) || a.rank - b.rank)
    .slice(0, CHOICES)
    .map(({ town, near }) => ({ town, near }))
}

/** The town to show for this pin: the leader's pick while it is one of its choices, else the first. */
export function startTownFor(pin: RidePoint | null, picked: string | null): StartTown | null {
  if (!pin) return null
  const choices = startTowns(pin)
  return choices.find((choice) => choice.town === picked) ?? choices[0] ?? null
}
