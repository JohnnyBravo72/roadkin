import { beforeEach, describe, expect, it, vi } from 'vitest'

// A fake Supabase client: the test sets what each function answers.
const client = { rpc: vi.fn() }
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
}

const FIELDS = {
  kind: 'long' as const,
  destination: 'Nordkapp',
  departsAt: '2027-01-09T08:00:00.000Z',
  returnsAt: null,
  meetingName: 'Ādaži fuel',
  meetingPoint: [24.3237, 57.0745] as [number, number],
  visibility: 'nearby' as const,
  pace: 'steady' as const,
  maxRiders: 4,
  learnersWelcome: false,
  note: null,
  bikeId: 'b2',
}

beforeEach(() => {
  client.rpc.mockReset()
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
          distanceKm: null,
          myRole: 'leader',
          meetingName: 'Ādaži fuel',
          meetingPoint: [24.3237, 57.0745],
        },
      ],
    })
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
