import { beforeEach, describe, expect, it, vi } from 'vitest'

// A fake Supabase client: the test sets what each function and table answers.
let ledgerRow: unknown = null
const filters: unknown[][] = []
const builder = {
  select: () => builder,
  eq: (...args: unknown[]) => (filters.push(args), builder),
  maybeSingle: async () => ({ data: ledgerRow, error: null }),
}
const client = { rpc: vi.fn(), from: vi.fn(() => builder) }
vi.mock('../supabase', () => ({ supabase: () => client }))

const api = await import('./points')

const answer = (data: unknown) => ({ data, error: null })

beforeEach(() => {
  client.rpc.mockReset()
  filters.length = 0
  ledgerRow = null
})

describe('points', () => {
  it('reads the balance, what was earned and this year', async () => {
    client.rpc.mockResolvedValue(answer([{ balance: 650, earned: 700, season: 150 }]))
    expect(await api.myPoints()).toEqual({
      ok: true,
      value: { balance: 650, earned: 700, season: 150 },
    })
    expect(client.rpc).toHaveBeenCalledWith('my_points')
  })

  it('reads the history a page at a time, leaving out what it does not know', async () => {
    client.rpc.mockResolvedValue(
      answer([
        {
          id: 9,
          amount: 150,
          kind: 'quest',
          note: null,
          created_at: '2026-12-25T10:00:00Z',
          quest_title: { en: 'Lighthouses', lv: 'Bākas' },
          badge_name: null,
        },
        {
          id: 10,
          amount: 50,
          kind: 'badge',
          note: null,
          created_at: '2026-12-25T10:00:01Z',
          quest_title: null,
          badge_name: { en: 'First quest', lv: 'Pirmais' },
        },
        {
          id: 8,
          amount: -50,
          kind: 'adjustment',
          note: 'Counted twice',
          created_at: '2026-12-24T10:00:00Z',
          quest_title: null,
        },
        {
          id: 7,
          amount: 5,
          kind: 'lottery',
          note: null,
          created_at: '2026-12-24T09:00:00Z',
          quest_title: null,
        },
      ]),
    )
    const result = await api.pointsHistory(12)
    expect(client.rpc).toHaveBeenCalledWith('my_points_history', { before: 12, page: 30 })
    expect(result).toEqual({
      ok: true,
      value: [
        {
          id: 9,
          amount: 150,
          kind: 'quest',
          note: null,
          at: '2026-12-25T10:00:00Z',
          questTitle: { en: 'Lighthouses', lv: 'Bākas' },
          badgeName: null,
        },
        {
          id: 10,
          amount: 50,
          kind: 'badge',
          note: null,
          at: '2026-12-25T10:00:01Z',
          questTitle: null,
          badgeName: { en: 'First quest', lv: 'Pirmais' },
        },
        {
          id: 8,
          amount: -50,
          kind: 'adjustment',
          note: 'Counted twice',
          at: '2026-12-24T10:00:00Z',
          questTitle: null,
          badgeName: null,
        },
      ],
    })
  })

  it("reads what a completed quest paid, or nothing when the day's 1 000 was full", async () => {
    ledgerRow = { amount: 50 }
    expect(await api.questPoints('run-1')).toEqual({ ok: true, value: 50 })
    expect(filters).toEqual([
      ['kind', 'quest'],
      ['source_id', 'run-1'],
    ])
    ledgerRow = null
    expect(await api.questPoints('run-1')).toEqual({ ok: true, value: 0 })
  })
})
