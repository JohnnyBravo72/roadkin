import { beforeEach, describe, expect, it, vi } from 'vitest'

// A fake Supabase client: the test sets what each function answers, and what a table read gives.
const table = vi.hoisted(() => ({
  select: vi.fn(),
  eq: vi.fn(),
  maybeSingle: vi.fn(),
}))
const client = { rpc: vi.fn(), from: vi.fn(() => table) }
vi.mock('../supabase', () => ({ supabase: () => client }))

const api = await import('./rideOuts')

const answer = (data: unknown) => ({ data, error: null })
const refused = (message: string) => ({ data: null, error: { message, code: '22023' } })

const CARD = {
  id: 'r1',
  leader_id: 'u1',
  leader_name: 'Mārtiņš',
  leader_avatar_path: null,
  leader_bike_model: 'Yamaha MT-07',
  leader_is_kin: false,
  destination_name: 'Nordkapp',
  departs_at: '2027-01-09T08:00:00+00:00',
  pace: 'steady',
  max_riders: 4,
  rider_count: 2,
  learners_welcome: false,
  note: null,
  visibility: 'nearby',
  status: 'open',
  cancelled_at: null,
  plan_changed_at: null,
  area_lat: 57.07,
  area_lng: 24.32,
  distance_km: null,
  my_role: 'leader',
  my_plan_confirmed_at: null,
  meeting_name: 'Ādaži fuel',
  meeting_lat: 57.0745,
  meeting_lng: 24.3237,
  kind: 'long',
  returns_at: '2027-01-19T21:00:00+00:00',
  start_town: 'Ādaži',
  start_town_near: false,
}

const FIELDS = {
  kind: 'long' as const,
  destination: 'Nordkapp',
  departsAt: '2027-01-09T08:00:00.000Z',
  returnsAt: null,
  meetingName: 'Ādaži fuel',
  meetingPoint: [24.3237, 57.0745] as [number, number],
  startTown: 'Ādaži',
  visibility: 'nearby' as const,
  pace: 'steady' as const,
  maxRiders: 4,
  learnersWelcome: false,
  note: null,
  bikeId: 'b2',
}

beforeEach(() => {
  client.rpc.mockReset()
  client.from.mockClear()
  table.select.mockReset().mockReturnValue(table)
  table.eq.mockReset().mockReturnValue(table)
  table.maybeSingle.mockReset()
})

describe('ride-outs API', () => {
  it('posts the form with the meeting point as latitude and longitude, and the bike', async () => {
    client.rpc.mockResolvedValueOnce(answer('r1'))
    expect(await api.postRideOut(FIELDS)).toEqual({ ok: true, value: 'r1' })
    expect(client.rpc).toHaveBeenCalledWith('post_ride_out', {
      destination_name: 'Nordkapp',
      departs_at: '2027-01-09T08:00:00.000Z',
      meeting_name: 'Ādaži fuel',
      meeting_lat: 57.0745,
      meeting_lng: 24.3237,
      visibility: 'nearby',
      pace: 'steady',
      max_riders: 4,
      learners_welcome: false,
      note: null,
      kind: 'long',
      returns_at: null,
      bike_id: 'b2',
      start_town: 'Ādaži',
      group_id: null,
    })
  })

  it("turns the database's refusals into the app's words", async () => {
    const cases = [
      ['ride_out.too_many_upcoming', 'tooManyUpcoming'],
      ['ride_out.departs_at', 'departsAt'],
      ['ride_out.returns_at', 'returnsAt'],
      ['ride_out.bike', 'bike'],
      ['ride_out.meeting_point', 'meetingPoint'],
      ['something new', 'unknown'],
    ] as const
    for (const [message, key] of cases) {
      client.rpc.mockResolvedValueOnce(refused(message))
      expect(await api.postRideOut(FIELDS)).toEqual({ ok: false, error: key })
    }
    client.rpc.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    expect(await api.postRideOut(FIELDS)).toEqual({ ok: false, error: 'network' })
  })

  it("reads the rider's ride-outs with their kind, planned end, bike and meeting point", async () => {
    client.rpc.mockResolvedValueOnce(answer([CARD, { ...CARD, id: null }]))
    const result = await api.myRideOuts()
    expect(client.rpc).toHaveBeenCalledWith('my_ride_outs')
    expect(result).toEqual({
      ok: true,
      value: [
        {
          id: 'r1',
          leaderId: 'u1',
          leaderName: 'Mārtiņš',
          leaderAvatarPath: null,
          leaderBike: 'Yamaha MT-07',
          leaderIsKin: false,
          kind: 'long',
          destination: 'Nordkapp',
          departsAt: '2027-01-09T08:00:00+00:00',
          returnsAt: '2027-01-19T21:00:00+00:00',
          pace: 'steady',
          maxRiders: 4,
          riderCount: 2,
          learnersWelcome: false,
          note: null,
          visibility: 'nearby',
          cancelled: false,
          planChangedAt: null,
          myPlanConfirmedAt: null,
          distanceKm: null,
          myRole: 'leader',
          startTown: 'Ādaži',
          startTownNear: false,
          meetingName: 'Ādaži fuel',
          meetingPoint: [24.3237, 57.0745],
        },
      ],
    })
  })

  it('asks for the feed with the rounded position in the request body only', async () => {
    client.rpc.mockResolvedValueOnce(answer([{ ...CARD, distance_km: 12, my_role: null }]))
    const result = await api.nearbyRideOuts({ lat: 56.95, lng: 24.11 })
    expect(client.rpc).toHaveBeenCalledWith('nearby_ride_outs', {
      lat: 56.95,
      lng: 24.11,
      radius_km: 50,
    })
    expect(result.ok && result.value[0]).toMatchObject({ id: 'r1', distanceKm: 12, myRole: null })
  })

  it("reads one ride's page, or null when the rider can't see it", async () => {
    client.rpc.mockResolvedValueOnce(answer([CARD]))
    expect(await api.rideOut('r1')).toMatchObject({ ok: true, value: { id: 'r1' } })
    expect(client.rpc).toHaveBeenCalledWith('ride_out', { ride_id: 'r1' })
    client.rpc.mockResolvedValueOnce(answer([]))
    expect(await api.rideOut('r1')).toEqual({ ok: true, value: null })
  })

  it('reads the riders with their bikes as allowed and whether they are friends', async () => {
    client.rpc.mockResolvedValueOnce(
      answer([
        {
          rider_id: 'u3',
          display_name: 'Kaspars',
          avatar_path: null,
          bike_model: null,
          status: 'joined',
          requested_at: '2026-12-11T10:00:00Z',
          decided_at: null,
          plan_confirmed_at: null,
          is_kin: true,
        },
        { rider_id: 'u4', status: 'something new' },
      ]),
    )
    expect(await api.rideOutMembers('r1')).toEqual({
      ok: true,
      value: [
        {
          riderId: 'u3',
          displayName: 'Kaspars',
          avatarPath: null,
          bike: null,
          status: 'joined',
          requestedAt: '2026-12-11T10:00:00Z',
          planConfirmedAt: null,
          isKin: true,
        },
      ],
    })
  })

  it('reads the link preview: first name or none, no bike, no meeting point', async () => {
    client.rpc.mockResolvedValueOnce(
      answer([
        {
          id: 'r1',
          leader_first_name: null,
          destination_name: 'Kolka',
          departs_at: '2027-01-09T08:00:00+00:00',
          pace: 'chill',
          max_riders: 6,
          rider_count: 2,
          learners_welcome: true,
          note: null,
          area_lat: 57.75,
          area_lng: 22.59,
          kind: 'short',
          returns_at: null,
        },
      ]),
    )
    const result = await api.publicRideOut('r1')
    expect(client.rpc).toHaveBeenCalledWith('public_ride_out', { ride_id: 'r1' })
    expect(result.ok && result.value).toMatchObject({
      id: 'r1',
      leaderName: null,
      leaderBike: null,
      destination: 'Kolka',
      visibility: 'everyone',
      meetingName: null,
      meetingPoint: null,
    })
    client.rpc.mockResolvedValueOnce(answer([]))
    expect(await api.publicRideOut('r2')).toEqual({ ok: true, value: null })
  })

  it('joins with the bike for the ride, or the main bike', async () => {
    client.rpc.mockResolvedValueOnce(answer('requested'))
    expect(await api.requestToJoin('r1', 'b2')).toEqual({ ok: true, value: 'requested' })
    expect(client.rpc).toHaveBeenLastCalledWith('request_to_join', { ride_id: 'r1', bike_id: 'b2' })
    client.rpc.mockResolvedValueOnce(answer('full'))
    expect(await api.requestToJoin('r1', null)).toEqual({ ok: true, value: 'full' })
    expect(client.rpc).toHaveBeenLastCalledWith('request_to_join', { ride_id: 'r1' })
    client.rpc.mockResolvedValueOnce(refused('ride_out.bike'))
    expect(await api.requestToJoin('r1', 'b9')).toEqual({ ok: false, error: 'bike' })
  })

  it('withdraws or leaves', async () => {
    client.rpc.mockResolvedValueOnce(answer(true))
    expect(await api.leaveRideOut('r1')).toEqual({ ok: true, value: true })
    expect(client.rpc).toHaveBeenCalledWith('leave_ride_out', { ride_id: 'r1' })
  })

  it('reads whether a joined rider has seen the latest change', async () => {
    client.rpc.mockResolvedValueOnce(
      answer([
        {
          ...CARD,
          my_role: 'joined',
          plan_changed_at: '2026-12-14T09:00:00Z',
          my_plan_confirmed_at: null,
        },
      ]),
    )
    const result = await api.rideOut('r1')
    expect(result.ok && result.value).toMatchObject({
      planChangedAt: '2026-12-14T09:00:00Z',
      myPlanConfirmedAt: null,
    })
  })

  it('says "Got it" for the rider', async () => {
    client.rpc.mockResolvedValueOnce(answer(true))
    expect(await api.confirmPlan('r1')).toEqual({ ok: true, value: true })
    expect(client.rpc).toHaveBeenCalledWith('confirm_plan', { ride_id: 'r1' })
    client.rpc.mockResolvedValueOnce(answer(false))
    expect(await api.confirmPlan('r1')).toEqual({ ok: true, value: false })
  })

  it("answers a rider's request and reads every answer", async () => {
    const cases = [
      ['joined', 'joined'],
      ['declined', 'declined'],
      ['full', 'full'],
      ['not_pending', 'notPending'],
      ['closed', 'closed'],
    ] as const
    for (const [data, value] of cases) {
      client.rpc.mockResolvedValueOnce(answer(data))
      expect(await api.answerRequest('r1', 'u4', true)).toEqual({ ok: true, value })
    }
    expect(client.rpc).toHaveBeenLastCalledWith('answer_request', {
      ride_id: 'r1',
      rider_id: 'u4',
      accept: true,
    })
    client.rpc.mockResolvedValueOnce(answer('something new'))
    expect(await api.answerRequest('r1', 'u4', false)).toEqual({ ok: false, error: 'unknown' })
  })

  it('takes a rider off the ride and cancels it', async () => {
    client.rpc.mockResolvedValueOnce(answer(true))
    expect(await api.removeRider('r1', 'u3')).toEqual({ ok: true, value: true })
    expect(client.rpc).toHaveBeenCalledWith('remove_rider', { ride_id: 'r1', rider_id: 'u3' })
    client.rpc.mockResolvedValueOnce(answer(null))
    expect(await api.cancelRideOut('r1')).toEqual({ ok: true, value: true })
    expect(client.rpc).toHaveBeenLastCalledWith('cancel_ride_out', { ride_id: 'r1' })
    client.rpc.mockResolvedValueOnce({ data: null, error: { message: 'ride_out.closed' } })
    expect(await api.cancelRideOut('r1')).toEqual({ ok: false, error: 'closed' })
  })

  it('moves the meeting point as latitude and longitude', async () => {
    client.rpc.mockResolvedValueOnce(answer(null))
    expect(await api.moveMeetingPoint('r1', 'Ādaži car park', [24.33, 57.08], 'Ādaži')).toEqual({
      ok: true,
      value: true,
    })
    expect(client.rpc).toHaveBeenCalledWith('move_meeting_point', {
      ride_id: 'r1',
      meeting_name: 'Ādaži car park',
      meeting_lat: 57.08,
      meeting_lng: 24.33,
      start_town: 'Ādaži',
    })
  })

  it('edits the ride, and moves the meeting point only when its name, pin or town changed', async () => {
    const before = {
      meetingName: 'Ādaži fuel',
      meetingPoint: [24.3237, 57.0745] as [number, number],
      startTown: 'Ādaži',
    }
    client.rpc.mockResolvedValueOnce(answer(null))
    expect(await api.editRideOut('r1', FIELDS, before)).toEqual({ ok: true, value: 'r1' })
    expect(client.rpc).toHaveBeenCalledTimes(1)
    expect(client.rpc).toHaveBeenCalledWith('update_ride_out', {
      ride_id: 'r1',
      destination_name: 'Nordkapp',
      departs_at: '2027-01-09T08:00:00.000Z',
      visibility: 'nearby',
      pace: 'steady',
      max_riders: 4,
      learners_welcome: false,
      note: null,
      kind: 'long',
      returns_at: null,
      bike_id: 'b2',
    })

    client.rpc.mockReset().mockResolvedValue(answer(null))
    const moved = { ...FIELDS, meetingPoint: [24.33, 57.08] as [number, number] }
    expect(await api.editRideOut('r1', moved, before)).toEqual({ ok: true, value: 'r1' })
    expect(client.rpc).toHaveBeenLastCalledWith('move_meeting_point', {
      ride_id: 'r1',
      meeting_name: 'Ādaži fuel',
      meeting_lat: 57.08,
      meeting_lng: 24.33,
      start_town: 'Ādaži',
    })

    client.rpc.mockReset().mockResolvedValue(answer(null))
    await api.editRideOut('r1', { ...FIELDS, meetingName: 'Ādaži' }, before)
    expect(client.rpc).toHaveBeenCalledTimes(2)

    client.rpc.mockReset().mockResolvedValue(answer(null))
    await api.editRideOut('r1', { ...FIELDS, startTown: 'Carnikava' }, before)
    expect(client.rpc).toHaveBeenLastCalledWith(
      'move_meeting_point',
      expect.objectContaining({ meeting_lat: 57.0745, start_town: 'Carnikava' }),
    )
  })

  it("stops at the database's first refusal of an edit", async () => {
    const before = { meetingName: 'Somewhere else', meetingPoint: null, startTown: null }
    client.rpc.mockResolvedValueOnce(refused('ride_out.max_riders_below_joined'))
    expect(await api.editRideOut('r1', FIELDS, before)).toEqual({
      ok: false,
      error: 'maxRidersBelowJoined',
    })
    expect(client.rpc).toHaveBeenCalledTimes(1)

    client.rpc.mockReset()
    client.rpc.mockResolvedValueOnce(answer(null))
    client.rpc.mockResolvedValueOnce({ data: null, error: { message: 'ride_out.closed' } })
    expect(await api.editRideOut('r1', FIELDS, before)).toEqual({ ok: false, error: 'closed' })
  })

  it("reads the bike the leader picked for their ride from the table's own row", async () => {
    table.maybeSingle.mockResolvedValueOnce({ data: { leader_bike_id: 'b2' }, error: null })
    expect(await api.rideLeaderBikeId('r1')).toEqual({ ok: true, value: 'b2' })
    expect(client.from).toHaveBeenCalledWith('ride_outs')
    expect(table.select).toHaveBeenCalledWith('leader_bike_id')
    expect(table.eq).toHaveBeenCalledWith('id', 'r1')
    table.maybeSingle.mockResolvedValueOnce({ data: null, error: null })
    expect(await api.rideLeaderBikeId('r1')).toEqual({ ok: true, value: null })
  })

  it('reads unknown values safely: a short ride, no role, no meeting point', async () => {
    client.rpc.mockResolvedValueOnce(
      answer([
        {
          ...CARD,
          kind: null,
          my_role: null,
          meeting_name: null,
          meeting_lat: null,
          meeting_lng: null,
          status: 'cancelled',
        },
      ]),
    )
    const result = await api.myRideOuts()
    expect(result.ok && result.value[0]).toMatchObject({
      kind: 'short',
      myRole: null,
      meetingName: null,
      meetingPoint: null,
      cancelled: true,
    })
  })
})
