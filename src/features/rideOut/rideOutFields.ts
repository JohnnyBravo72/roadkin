import type {
  RideKind,
  RideOut,
  RideOutFields,
  RidePace,
  RidePoint,
  RideVisibility,
} from '../../lib/api/rideOuts'
import { startTownFor } from './startTown'

/**
 * The posting form's values and its checks (M5 task 2). The database checks the same rules
 * (supabase/migrations/*_ride_out_kinds.sql); the form checks them first so a rider learns at
 * once, in words, what to change. Dates and times are the phone's own (local) ones.
 */

export const DESTINATION_MAX = 80
export const MEETING_NAME_MAX = 80
export const NOTE_MAX = 280
export const MIN_RIDERS = 2
export const MAX_RIDERS = 15
/** How far ahead a ride may depart (D18). */
export const DAYS_AHEAD: Record<RideKind, number> = { short: 14, long: 60 }
/** A long ride is back at most this many days after the day it leaves (D18). */
export const LONG_RETURN_DAYS = 14
/** The time a long ride's return date is sent as: the database allows 15 days after departure. */
const RETURN_DAY_TIME = '23:00'

export interface RideOutDraft {
  kind: RideKind
  destination: string
  meetingName: string
  meetingPoint: RidePoint | null
  /** The start town the leader picked (D73); null: the one worked out from the pin. */
  startTown: string | null
  /** YYYY-MM-DD, the phone's date. */
  date: string
  /** HH:MM, the phone's time. */
  time: string
  /** Short rides: "Back around", HH:MM on the same day, or ''. */
  backTime: string
  /** Long rides: the return date, YYYY-MM-DD, or ''. */
  backDate: string
  visibility: RideVisibility
  pace: RidePace
  maxRiders: number
  learnersWelcome: boolean
  note: string
  bikeId: string | null
}

/** What to fix (keys under rideOut.form.errors in the language files). */
export type RideOutFieldError =
  | 'destination'
  | 'meetingName'
  | 'meetingPoint'
  | 'departsPast'
  | 'departsTooFarShort'
  | 'departsTooFarLong'
  | 'backShort'
  | 'backLong'
  | 'note'

export type ReadRideOut =
  { ok: true; fields: RideOutFields } | { ok: false; error: RideOutFieldError }

const pad = (n: number) => String(n).padStart(2, '0')

/** The phone's date of this moment, YYYY-MM-DD. */
export function localDate(at: Date): string {
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`
}

/** The phone's time of this moment, HH:MM. */
export function localTime(at: Date): string {
  return `${pad(at.getHours())}:${pad(at.getMinutes())}`
}

/** The moment of a phone date and time; null if either can't be read. */
export function atLocal(date: string, time: string): Date | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  const t = /^(\d{2}):(\d{2})$/.exec(time)
  if (!d || !t) return null
  const at = new Date(+d[1], +d[2] - 1, +d[3], +t[1], +t[2])
  return Number.isNaN(at.getTime()) || localDate(at) !== date ? null : at
}

/** A phone date some days later, YYYY-MM-DD. */
export function addDays(date: string, days: number): string {
  const at = atLocal(date, '12:00')
  if (!at) return date
  at.setDate(at.getDate() + days)
  return localDate(at)
}

/** A sensible departure to start from: 45 minutes from now, on the next quarter hour. */
export function nextSlot(now: Date): { date: string; time: string } {
  const quarter = 15 * 60_000
  const at = new Date(Math.ceil((now.getTime() + 45 * 60_000) / quarter) * quarter)
  return { date: localDate(at), time: localTime(at) }
}

// Control characters, which the database turns into spaces in a one-line name.
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/g

/** A text the way the database stores a one-line name: control characters and runs of spaces as one. */
export function tidyLine(text: string): string {
  return text.replace(CONTROL, ' ').replace(/\s+/g, ' ').trim()
}

/** A new form: a short ride leaving in about an hour, the main bike. */
export function newDraft(now: Date, kind: RideKind = 'short'): RideOutDraft {
  const slot = nextSlot(now)
  return {
    kind,
    destination: '',
    meetingName: '',
    meetingPoint: null,
    startTown: null,
    date: slot.date,
    time: slot.time,
    backTime: '',
    backDate: '',
    visibility: 'nearby',
    pace: 'steady',
    maxRiders: 6,
    learnersWelcome: false,
    note: '',
    bikeId: null,
  }
}

/**
 * "Ride again" (RK-135): a past ride's form with a new departure. The same time of day, today if
 * that is still ahead, else tomorrow; a short ride keeps its "Back around"; a long ride's return
 * date is chosen again.
 */
export function draftFrom(ride: RideOut, now: Date): RideOutDraft {
  const departs = new Date(ride.departsAt)
  const time = localTime(departs)
  const today = localDate(now)
  const todayAt = atLocal(today, time)
  const date =
    todayAt && todayAt.getTime() > now.getTime() + 15 * 60_000 ? today : addDays(today, 1)
  return {
    ...newDraft(now, ride.kind),
    destination: ride.destination,
    meetingName: ride.meetingName ?? '',
    meetingPoint: ride.meetingPoint,
    startTown: ride.startTown,
    date,
    time,
    backTime: ride.kind === 'short' && ride.returnsAt ? localTime(new Date(ride.returnsAt)) : '',
    // "Ride again" from a group ride starts as friends-only, the narrowest to choose from: the
    // card doesn't carry the group, and the rider picks again.
    visibility: ride.visibility === 'group' ? 'kin' : ride.visibility,
    pace: ride.pace,
    maxRiders: ride.maxRiders,
    learnersWelcome: ride.learnersWelcome,
    note: ride.note ?? '',
  }
}

/**
 * Editing a ride (M5 task 4): the form as the ride is now, with the leader's bike for it (null:
 * the main bike). A long ride's return date is the day it is sent for (23:00 that day).
 */
export function draftForEdit(ride: RideOut, bikeId: string | null): RideOutDraft {
  const departs = new Date(ride.departsAt)
  const back = ride.returnsAt ? new Date(ride.returnsAt) : null
  return {
    kind: ride.kind,
    destination: ride.destination,
    meetingName: ride.meetingName ?? '',
    meetingPoint: ride.meetingPoint,
    startTown: ride.startTown,
    date: localDate(departs),
    time: localTime(departs),
    backTime: ride.kind === 'short' && back ? localTime(back) : '',
    backDate: ride.kind === 'long' && back ? localDate(back) : '',
    visibility: ride.visibility,
    pace: ride.pace,
    maxRiders: ride.maxRiders,
    learnersWelcome: ride.learnersWelcome,
    note: ride.note ?? '',
    bikeId,
  }
}

/** The departure the form shows, or null while the date or time can't be read. */
export function draftDeparture(draft: RideOutDraft): Date | null {
  return atLocal(draft.date, draft.time)
}

/** The planned end the form shows, or null without one (or while it can't be read). */
export function draftReturn(draft: RideOutDraft): Date | null {
  return returnsAt(draft) ?? null
}

/** The planned end the form would send, or null without one. Undefined: it can't be read. */
function returnsAt(draft: RideOutDraft): Date | null | undefined {
  if (draft.kind === 'short') {
    return draft.backTime ? (atLocal(draft.date, draft.backTime) ?? undefined) : null
  }
  return draft.backDate ? (atLocal(draft.backDate, RETURN_DAY_TIME) ?? undefined) : null
}

/** Checks the form; the values to post, or the first thing to fix (in the form's order). */
export function readRideOutForm(draft: RideOutDraft, now: Date): ReadRideOut {
  const destination = tidyLine(draft.destination)
  if (!destination || destination.length > DESTINATION_MAX) {
    return { ok: false, error: 'destination' }
  }
  const meetingName = tidyLine(draft.meetingName)
  if (!meetingName || meetingName.length > MEETING_NAME_MAX) {
    return { ok: false, error: 'meetingName' }
  }
  if (!draft.meetingPoint) return { ok: false, error: 'meetingPoint' }

  const departs = atLocal(draft.date, draft.time)
  if (!departs || departs.getTime() <= now.getTime()) return { ok: false, error: 'departsPast' }
  // The database counts exact days from now (DST changes make a calendar day 23 or 25 hours).
  if (departs.getTime() > now.getTime() + DAYS_AHEAD[draft.kind] * 86_400_000) {
    return { ok: false, error: draft.kind === 'long' ? 'departsTooFarLong' : 'departsTooFarShort' }
  }

  const back = returnsAt(draft)
  const backError = draft.kind === 'long' ? 'backLong' : 'backShort'
  if (back === undefined || (back && back.getTime() <= departs.getTime())) {
    return { ok: false, error: backError }
  }
  if (back && draft.kind === 'long' && draft.backDate > addDays(draft.date, LONG_RETURN_DAYS)) {
    return { ok: false, error: backError }
  }

  const note = draft.note.trim()
  if (note.length > NOTE_MAX) return { ok: false, error: 'note' }

  return {
    ok: true,
    fields: {
      kind: draft.kind,
      destination,
      departsAt: departs.toISOString(),
      returnsAt: back ? back.toISOString() : null,
      meetingName,
      meetingPoint: draft.meetingPoint,
      startTown: startTownFor(draft.meetingPoint, draft.startTown)?.town ?? null,
      visibility: draft.visibility,
      pace: draft.pace,
      maxRiders: Math.min(MAX_RIDERS, Math.max(MIN_RIDERS, Math.round(draft.maxRiders))),
      learnersWelcome: draft.learnersWelcome,
      note: note || null,
      bikeId: draft.bikeId,
    },
  }
}
