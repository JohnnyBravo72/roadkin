import type { TFunction } from 'i18next'
import type { IconName } from '../../components/icons/iconNames'
import type { RideState } from '../../lib/api/rideStates'

/**
 * What changed on the rider's ride-outs, found by comparing the last answer the phone had
 * (knownRides.ts) with the new one. So it also covers what happened while the phone was locked,
 * offline or the app was closed, and counts what is different now: a request sent and withdrawn
 * meanwhile is nothing.
 */

/** A ride as the phone knows it. Other riders only as ids. */
export interface KnownRide {
  id: string
  standing: 'leader' | 'requested' | 'joined'
  destination: string
  departsAt: string
  cancelled: boolean
  planChangedAt: string | null
  asking: string[]
  joined: string[]
}

export type RideNewsKind =
  'removed' | 'cancelled' | 'planChanged' | 'accepted' | 'request' | 'riderJoined' | 'riderLeft'

export interface RideNewsItem {
  kind: RideNewsKind
  destination: string
  departsAt: string
}

/** Riders see a ride until 12 hours after it leaves. */
const SEEN_AFTER_MS = 12 * 3_600_000

/** The rides worth knowing until the next answer: led, joined or asked to join. */
export function knownRidesOf(states: readonly RideState[]): KnownRide[] {
  return states.flatMap((state): KnownRide[] =>
    (state.standing === 'leader' ||
      state.standing === 'requested' ||
      state.standing === 'joined') &&
    state.destination !== null &&
    state.departsAt !== null
      ? [
          {
            id: state.id,
            standing: state.standing,
            destination: state.destination,
            departsAt: state.departsAt,
            cancelled: state.cancelled,
            planChangedAt: state.planChangedAt,
            asking: state.asking,
            joined: state.joined,
          },
        ]
      : [],
  )
}

/**
 * The news between two answers, only of what others did: what the rider did themself (joined,
 * left, accepted, removed, cancelled, on this phone or another) is no news. Removals and
 * cancellations first (the rider could set off for a ride that isn't there), each by departure.
 */
export function rideNews(
  before: readonly KnownRide[],
  states: readonly RideState[],
  now: number,
): RideNewsItem[] {
  const news: RideNewsItem[] = []
  const nowById = new Map(states.map((state) => [state.id, state]))

  for (const ride of before) {
    if (ride.standing === 'leader' || ride.cancelled) continue
    const state = nowById.get(ride.id)
    const add = (kind: RideNewsKind, departsAt = ride.departsAt) =>
      news.push({ kind, destination: state?.destination ?? ride.destination, departsAt })

    if (!state) {
      // Gone with its leader's account. (Or over: then there is nothing to say.)
      if (Date.parse(ride.departsAt) > now - SEEN_AFTER_MS) add('cancelled')
    } else if (state.standing === 'declined') {
      // A request that was declined is only shown on the ride's page.
      if (ride.standing === 'joined') add('removed')
    } else if (state.standing === 'requested' || state.standing === 'joined') {
      const departsAt = state.departsAt ?? ride.departsAt
      if (state.cancelled) add('cancelled', departsAt)
      else if (ride.standing === 'requested' && state.standing === 'joined') {
        add('accepted', departsAt)
      } else if (
        state.standing === 'joined' &&
        state.planChangedAt !== null &&
        state.planChangedAt !== ride.planChangedAt
      ) {
        add('planChanged', departsAt)
      }
    }
  }

  const beforeById = new Map(before.map((ride) => [ride.id, ride]))
  for (const state of states) {
    if (state.standing !== 'leader' || state.cancelled || !state.destination) continue
    const ride = beforeById.get(state.id)
    const asked = ride?.asking ?? []
    const rode = ride?.joined ?? []
    const add = (kind: RideNewsKind) =>
      news.push({ kind, destination: state.destination ?? '', departsAt: state.departsAt ?? '' })
    for (const rider of state.asking) if (!asked.includes(rider)) add('request')
    for (const rider of state.joined) {
      // Asking before and in now: the leader accepted them.
      if (!rode.includes(rider) && !asked.includes(rider)) add('riderJoined')
    }
    for (const rider of rode) {
      const still = state.joined.includes(rider) || state.asking.includes(rider)
      // Declined: the leader took them off. Otherwise they left, also by blocking the leader or
      // deleting their account.
      if (!still && !state.declined.includes(rider)) add('riderLeft')
    }
  }

  const urgent = (item: RideNewsItem) => (isUrgent(item) ? 0 : 1)
  return news.sort(
    (a, b) => urgent(a) - urgent(b) || Date.parse(a.departsAt) - Date.parse(b.departsAt),
  )
}

const isUrgent = (item: RideNewsItem) => item.kind === 'removed' || item.kind === 'cancelled'

const ICONS: Record<RideNewsKind, IconName> = {
  removed: 'info',
  cancelled: 'info',
  planChanged: 'alert',
  accepted: 'check',
  request: 'users',
  riderJoined: 'users',
  riderLeft: 'users',
}

export interface RideNewsToast {
  message: string
  icon: IconName
  /** A removal or a cancellation stays longer. */
  long: boolean
}

/**
 * One toast for all of it: the only change by name, or how many there are. A removal or a
 * cancellation is always named, with the number of the others after it.
 */
export function rideNewsToast(news: readonly RideNewsItem[], t: TFunction): RideNewsToast | null {
  const [first] = news
  if (!first) return null
  if (news.length > 1 && !isUrgent(first)) {
    return { message: t('rideOut.live.changes', { count: news.length }), icon: 'info', long: false }
  }
  const text = t(`rideOut.live.${first.kind}`, { destination: first.destination })
  const others = news.length - 1
  return {
    message: others > 0 ? `${text} ${t('rideOut.live.more', { count: others })}` : text,
    icon: ICONS[first.kind],
    long: isUrgent(first),
  }
}
