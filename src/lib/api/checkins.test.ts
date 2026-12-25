import { beforeEach, describe, expect, it, vi } from 'vitest'

// A fake Supabase client: the test sets what each table, function and upload answers.
const tables: Record<string, unknown> = {}
const calls: { table: string; filters: unknown[][] }[] = []
function query(table: string) {
  const filters: unknown[][] = []
  calls.push({ table, filters })
  const answer = () => ({ data: tables[table] ?? null, error: null })
  const builder = {
    select: () => builder,
    eq: (...args: unknown[]) => (filters.push(['eq', ...args]), builder),
    in: (...args: unknown[]) => (filters.push(['in', ...args]), builder),
    maybeSingle: async () => answer(),
    then: (resolve: (value: unknown) => unknown) => Promise.resolve(answer()).then(resolve),
  }
  return builder
}
const upload = vi.fn()
const client = {
  from: vi.fn(query),
  rpc: vi.fn(),
  storage: { from: vi.fn(() => ({ upload })) },
}
vi.mock('../supabase', () => ({ supabase: () => client }))

const api = await import('./checkins')

const answer = (data: unknown) => ({ data, error: null })
const IMAGE = {
  blob: new Blob(['x'], { type: 'image/webp' }),
  extension: 'webp' as const,
  width: 1600,
  height: 1200,
}

beforeEach(() => {
  for (const key of Object.keys(tables)) delete tables[key]
  calls.length = 0
  client.rpc.mockReset()
  upload.mockReset()
})

describe("a rider's progress on a quest", () => {
  it('is nothing before the first check-in', async () => {
    expect(await api.myQuestProgress('q1')).toEqual({ ok: true, value: null })
  })

  it('reads the run and its check-ins: done, being checked, or a photo still to send', async () => {
    tables.quest_runs = {
      id: 'r1',
      status: 'active',
      review: 'none',
      completed_at: null,
      review_note: null,
    }
    tables.checkins = [
      { checkpoint_id: 'c1', status: 'done', photo_due_by: '2026-12-25T09:10:00Z' },
      { checkpoint_id: 'c2', status: 'flagged', photo_due_by: '2026-12-25T09:20:00Z' },
      { checkpoint_id: 'c3', status: 'awaiting_photo', photo_due_by: '2999-01-01T00:00:00Z' },
      // Its 10 minutes are up: as if it never happened.
      { checkpoint_id: 'c4', status: 'awaiting_photo', photo_due_by: '2000-01-01T00:00:00Z' },
    ]
    expect(await api.myQuestProgress('q1')).toEqual({
      ok: true,
      value: {
        runId: 'r1',
        status: 'active',
        review: 'none',
        completedAt: null,
        reviewNote: null,
        checkpoints: { c1: 'done', c2: 'checking', c3: 'awaitingPhoto' },
      },
    })
    expect(calls.map((call) => [call.table, call.filters])).toEqual([
      ['quest_runs', [['eq', 'quest_id', 'q1']]],
      [
        'checkins',
        [
          ['eq', 'run_id', 'r1'],
          ['in', 'status', ['awaiting_photo', 'done', 'flagged']],
        ],
      ],
    ])
  })
})

describe('checking in', () => {
  it('sends one reading, and answers ok with the photo slot', async () => {
    client.rpc.mockResolvedValue(
      answer([
        { result: 'ok', checkin: 'k1', photo_due_by: '2026-12-25T09:10:00Z', distance_m: 12 },
      ]),
    )
    expect(await api.startCheckin('c1', { lat: 56.95, lng: 24.1, accuracy: 9 })).toEqual({
      ok: true,
      value: { result: 'ok', checkin: 'k1', photoDueBy: '2026-12-25T09:10:00Z', distance: 12 },
    })
    expect(client.rpc).toHaveBeenCalledWith('start_checkin', {
      checkpoint: 'c1',
      lat: 56.95,
      lng: 24.1,
      accuracy: 9,
    })
  })

  it.each([
    [
      { result: 'too_far', distance_m: 340 },
      { result: 'tooFar', distance: 340 },
    ],
    [{ result: 'poor_accuracy' }, { result: 'poorAccuracy' }],
    [{ result: 'out_of_order' }, { result: 'outOfOrder' }],
    [{ result: 'already' }, { result: 'already' }],
    [{ result: 'too_many_tries' }, { result: 'tooManyTries' }],
    [{ result: 'closed' }, { result: 'closed' }],
  ])('passes on the answer %o', async (row, value) => {
    client.rpc.mockResolvedValue(answer([row]))
    expect(await api.startCheckin('c1', { lat: 56.95, lng: 24.1, accuracy: 9 })).toEqual({
      ok: true,
      value,
    })
  })

  it("uploads the photo into the rider's own folder, never over a file", async () => {
    upload.mockResolvedValue({ data: {}, error: null })
    expect(await api.uploadCheckinPhoto('r9', 'k1', IMAGE)).toEqual({ ok: true, value: 'uploaded' })
    expect(client.storage.from).toHaveBeenCalledWith('checkin-photos')
    expect(upload).toHaveBeenCalledWith('r9/k1.webp', IMAGE.blob, {
      contentType: 'image/webp',
      cacheControl: '31536000',
      upsert: false,
    })
  })

  it('counts a photo already there, and says when its slot has closed', async () => {
    upload.mockResolvedValueOnce({
      data: null,
      error: { message: 'The resource already exists', statusCode: '409' },
    })
    expect(await api.uploadCheckinPhoto('r9', 'k1', IMAGE)).toEqual({ ok: true, value: 'uploaded' })
    upload.mockResolvedValueOnce({
      data: null,
      error: { message: 'new row violates row-level security policy', statusCode: '403' },
    })
    expect(await api.uploadCheckinPhoto('r9', 'k1', IMAGE)).toEqual({ ok: true, value: 'late' })
  })

  it.each([
    ['done', 'done'],
    ['photo_missing', 'photoMissing'],
    ['expired', 'expired'],
    ['already', 'already'],
    ['not_found', 'notFound'],
  ])('finishes, or says why not: %s', async (raw, value) => {
    client.rpc.mockResolvedValue(answer(raw))
    expect(await api.finishCheckin('k1')).toEqual({ ok: true, value })
    expect(client.rpc).toHaveBeenCalledWith('finish_checkin', { checkin: 'k1' })
  })
})
