import { describe, expect, it } from 'vitest'
import type { RideOut } from '../../lib/api/rideOuts'
import {
  addDays,
  atLocal,
  draftForEdit,
  draftFrom,
  localDate,
  newDraft,
  nextSlot,
  readRideOutForm,
  tidyLine,
  type RideOutDraft,
} from './rideOutFields'

// Thursday 10 December 2026, 09:20 on the phone's clock.
const NOW = new Date(2026, 11, 10, 9, 20)

function filled(extra: Partial<RideOutDraft> = {}): RideOutDraft {
  return {
    ...newDraft(NOW),
    destination: 'Cape Kolka',
    meetingName: 'Fuel station, Ulbroka',
    meetingPoint: [24.2853, 56.9365],
    startTown: null,
    ...extra,
  }
}

describe('the ride-out form', () => {
  it('starts a short ride about an hour from now, on the next quarter hour', () => {
    expect(nextSlot(NOW)).toEqual({ date: '2026-12-10', time: '10:15' })
    expect(nextSlot(new Date(2026, 11, 10, 23, 30))).toEqual({ date: '2026-12-11', time: '00:15' })
    const draft = newDraft(NOW)
    expect(draft).toMatchObject({
      kind: 'short',
      visibility: 'nearby',
      pace: 'steady',
      maxRiders: 6,
    })
    expect(draft.bikeId).toBeNull()
  })

  it('reads phone dates and times, and refuses ones that do not exist', () => {
    expect(atLocal('2026-12-10', '10:15')?.getHours()).toBe(10)
    expect(atLocal('2026-02-30', '10:00')).toBeNull()
    expect(atLocal('2026-12-10', '')).toBeNull()
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(localDate(NOW)).toBe('2026-12-10')
  })

  it('tidies names to one line, as the database stores them', () => {
    expect(tidyLine('  Ulbroka \t  fuel\n')).toBe('Ulbroka fuel')
  })

  it('posts a filled short ride with times in ISO and no planned end', () => {
    const read = readRideOutForm(filled(), NOW)
    expect(read).toEqual({
      ok: true,
      fields: {
        kind: 'short',
        destination: 'Cape Kolka',
        departsAt: new Date(2026, 11, 10, 10, 15).toISOString(),
        returnsAt: null,
        meetingName: 'Fuel station, Ulbroka',
        meetingPoint: [24.2853, 56.9365],
        startTown: 'Ulbroka',
        visibility: 'nearby',
        pace: 'steady',
        maxRiders: 6,
        learnersWelcome: false,
        note: null,
        bikeId: null,
      },
    })
  })

  it('asks for what is missing, in the order of the form', () => {
    expect(readRideOutForm(filled({ destination: '   ' }), NOW)).toEqual({
      ok: false,
      error: 'destination',
    })
    expect(readRideOutForm(filled({ meetingName: '' }), NOW)).toEqual({
      ok: false,
      error: 'meetingName',
    })
    expect(readRideOutForm(filled({ meetingPoint: null }), NOW)).toEqual({
      ok: false,
      error: 'meetingPoint',
    })
    expect(readRideOutForm(filled({ note: 'x'.repeat(281) }), NOW)).toEqual({
      ok: false,
      error: 'note',
    })
  })

  it('keeps the departure ahead: now or earlier is refused', () => {
    expect(readRideOutForm(filled({ time: '09:20' }), NOW)).toEqual({
      ok: false,
      error: 'departsPast',
    })
    expect(readRideOutForm(filled({ time: '' }), NOW)).toEqual({ ok: false, error: 'departsPast' })
  })

  it('lets a short ride leave within 14 days and a long one within 60 (D18)', () => {
    expect(readRideOutForm(filled({ date: '2026-12-24', time: '09:00' }), NOW).ok).toBe(true)
    expect(readRideOutForm(filled({ date: '2026-12-24', time: '09:30' }), NOW)).toEqual({
      ok: false,
      error: 'departsTooFarShort',
    })
    expect(readRideOutForm(filled({ kind: 'long', date: '2027-02-07' }), NOW).ok).toBe(true)
    expect(readRideOutForm(filled({ kind: 'long', date: '2027-02-09' }), NOW)).toEqual({
      ok: false,
      error: 'departsTooFarLong',
    })
  })

  it('sends a short ride back the same day, after it leaves', () => {
    const read = readRideOutForm(filled({ backTime: '14:00' }), NOW)
    expect(read.ok && read.fields.returnsAt).toBe(new Date(2026, 11, 10, 14, 0).toISOString())
    expect(readRideOutForm(filled({ backTime: '10:15' }), NOW)).toEqual({
      ok: false,
      error: 'backShort',
    })
    expect(readRideOutForm(filled({ backTime: '08:00' }), NOW)).toEqual({
      ok: false,
      error: 'backShort',
    })
  })

  it('sends a long ride back on its day or up to 14 days later, at 23:00 that day', () => {
    const long = (backDate: string) => filled({ kind: 'long', date: '2026-12-12', backDate })
    const read = readRideOutForm(long('2026-12-26'), NOW)
    expect(read.ok && read.fields.returnsAt).toBe(new Date(2026, 11, 26, 23, 0).toISOString())
    expect(readRideOutForm(long('2026-12-12'), NOW).ok).toBe(true)
    expect(readRideOutForm(long('2026-12-27'), NOW)).toEqual({ ok: false, error: 'backLong' })
    expect(readRideOutForm(long('2026-12-11'), NOW)).toEqual({ ok: false, error: 'backLong' })
  })

  it('keeps the group between 2 and 15 riders and a blank note as none', () => {
    const read = readRideOutForm(filled({ maxRiders: 40, note: '  \n ' }), NOW)
    expect(read.ok && read.fields.maxRiders).toBe(15)
    expect(read.ok && read.fields.note).toBeNull()
  })

  it('"Ride again" fills the form from a past ride, leaving at the same time of day', () => {
    const past: RideOut = {
      id: 'r1',
      leaderId: 'me',
      leaderName: 'Mārtiņš',
      leaderAvatarPath: null,
      leaderBike: 'Honda Africa Twin',
      leaderIsKin: false,
      kind: 'short',
      destination: 'Sigulda',
      departsAt: new Date(2026, 10, 28, 10, 0).toISOString(),
      returnsAt: new Date(2026, 10, 28, 16, 30).toISOString(),
      pace: 'chill',
      maxRiders: 4,
      riderCount: 3,
      learnersWelcome: true,
      note: 'Coffee in Ligatne',
      visibility: 'kin',
      cancelled: false,
      planChangedAt: null,
      myPlanConfirmedAt: null,
      distanceKm: null,
      myRole: 'leader',
      meetingName: 'Ulbroka fuel',
      meetingPoint: [24.2853, 56.9365],
      startTown: 'Rīga',
      startTownNear: true,
    }
    expect(draftFrom(past, NOW)).toMatchObject({
      kind: 'short',
      destination: 'Sigulda',
      meetingName: 'Ulbroka fuel',
      meetingPoint: [24.2853, 56.9365],
      startTown: 'Rīga',
      date: '2026-12-10',
      time: '10:00',
      backTime: '16:30',
      visibility: 'kin',
      pace: 'chill',
      maxRiders: 4,
      learnersWelcome: true,
      note: 'Coffee in Ligatne',
    })
    // At 09:50 there are under 15 minutes left before 10:00, so tomorrow.
    expect(draftFrom(past, new Date(2026, 11, 10, 9, 50)).date).toBe('2026-12-11')
  })

  it('an edit starts from the ride as it is, with the bike picked for it', () => {
    const ride: RideOut = {
      id: 'r1',
      leaderId: 'me',
      leaderName: 'Mārtiņš',
      leaderAvatarPath: null,
      leaderBike: 'Yamaha Ténéré 700',
      leaderIsKin: false,
      kind: 'long',
      destination: 'Nordkapp',
      departsAt: new Date(2026, 11, 19, 7, 30).toISOString(),
      // A long ride's return date is sent as 23:00 that day.
      returnsAt: new Date(2026, 11, 27, 23, 0).toISOString(),
      pace: 'steady',
      maxRiders: 5,
      riderCount: 3,
      learnersWelcome: false,
      note: null,
      visibility: 'everyone',
      cancelled: false,
      planChangedAt: null,
      myPlanConfirmedAt: null,
      distanceKm: null,
      myRole: 'leader',
      meetingName: 'Ādaži fuel',
      meetingPoint: [24.3237, 57.0745],
      startTown: 'Carnikava',
      startTownNear: true,
    }
    const draft = draftForEdit(ride, 'b2')
    expect(draft).toEqual({
      kind: 'long',
      destination: 'Nordkapp',
      meetingName: 'Ādaži fuel',
      meetingPoint: [24.3237, 57.0745],
      startTown: 'Carnikava',
      date: '2026-12-19',
      time: '07:30',
      backTime: '',
      backDate: '2026-12-27',
      visibility: 'everyone',
      pace: 'steady',
      maxRiders: 5,
      learnersWelcome: false,
      note: '',
      bikeId: 'b2',
    })
    // Sent unchanged, it is the same ride.
    const read = readRideOutForm(draft, NOW)
    expect(read.ok && read.fields).toMatchObject({
      departsAt: ride.departsAt,
      returnsAt: ride.returnsAt,
      bikeId: 'b2',
    })

    const short = draftForEdit(
      { ...ride, kind: 'short', returnsAt: new Date(2026, 11, 19, 16, 45).toISOString() },
      null,
    )
    expect(short).toMatchObject({ backTime: '16:45', backDate: '', bikeId: null })
  })
})
