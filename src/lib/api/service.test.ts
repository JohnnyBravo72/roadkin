import { beforeEach, describe, expect, it, vi } from 'vitest'

// A fake Supabase client: records each call and answers with what the test sets.
const log: string[] = []
const answers = {
  items: { data: [] as unknown[], error: null as unknown },
  status: { data: [] as unknown[], error: null as unknown },
  update: { error: null as unknown },
  insert: { error: null as unknown },
}
const client = {
  rpc: (name: string, args: Record<string, unknown>) => {
    log.push(`rpc ${name} ${JSON.stringify(args)}`)
    return Promise.resolve(answers.status)
  },
  from: (table: string) => ({
    select: () => ({
      eq: (column: string, value: string) => {
        log.push(`select ${table} ${column}=${value}`)
        return Promise.resolve(answers.items)
      },
    }),
    update: (values: Record<string, unknown>) => ({
      eq: (column: string, value: string) => {
        log.push(`update ${table} ${JSON.stringify(values)} ${column}=${value}`)
        return Promise.resolve(answers.update)
      },
    }),
    insert: (values: Record<string, unknown>) => {
      log.push(`insert ${table} ${JSON.stringify(values)}`)
      return Promise.resolve(answers.insert)
    },
  }),
}
vi.mock('../supabase', () => ({ supabase: () => client }))

const api = await import('./service')

const BIKE = 'b1'
const item = (id: string, kind = 'oil', extra: Record<string, unknown> = {}) => ({
  id,
  kind,
  name: null,
  last_done_on: '2026-06-01',
  last_done_km: 10000,
  interval_km: 6000,
  interval_months: 12,
  ...extra,
})
const status = (id: string, due: string | null, extra: Record<string, unknown> = {}) => ({
  item_id: id,
  kind: 'oil',
  name: null,
  estimated_km: 15000,
  due_km: 16000,
  due_on: '2027-06-01',
  km_left: 1000,
  days_left: 175,
  due,
  odometer_check: false,
  ...extra,
})

beforeEach(() => {
  log.length = 0
  answers.items = { data: [], error: null }
  answers.status = { data: [], error: null }
  answers.update = { error: null }
  answers.insert = { error: null }
})

describe('getBikeService', () => {
  it('lists the items in bike_status() order, each with what it says', async () => {
    answers.items.data = [item('chain', 'chain'), item('oil')]
    answers.status.data = [status('oil', 'soon', { km_left: 300 }), status('chain', 'ok')]
    const result = await api.getBikeService(BIKE)
    expect(result.ok && result.value.items.map((row) => [row.id, row.status.due])).toEqual([
      ['oil', 'soon'],
      ['chain', 'ok'],
    ])
    expect(result.ok && result.value.items[0]).toMatchObject({
      kind: 'oil',
      intervalKm: 6000,
      lastDoneOn: '2026-06-01',
      status: { kmLeft: 300, dueKm: 16000, dueOn: '2027-06-01' },
    })
    expect(log).toEqual([
      `select bike_service_items bike_id=${BIKE}`,
      `rpc bike_status {"bike":"${BIKE}"}`,
    ])
  })

  it('says when the odometer needs a reading; with no items, it never asks', async () => {
    answers.items.data = [item('oil')]
    answers.status.data = [status('oil', null, { odometer_check: true, km_left: null })]
    let result = await api.getBikeService(BIKE)
    expect(result.ok && result.value.odometerCheck).toBe(true)
    answers.items.data = []
    answers.status.data = []
    result = await api.getBikeService(BIKE)
    expect(result).toEqual({ ok: true, value: { items: [], odometerCheck: false } })
  })

  it('an item added between the two answers comes last, without a status yet', async () => {
    answers.items.data = [item('oil'), item('new', 'tyres')]
    answers.status.data = [status('oil', 'ok')]
    const result = await api.getBikeService(BIKE)
    expect(result.ok && result.value.items.map((row) => [row.id, row.status.due])).toEqual([
      ['oil', 'ok'],
      ['new', null],
    ])
  })

  it('an unknown kind from a newer database reads as Other', async () => {
    answers.items.data = [item('x', 'valves', { name: 'Valves' })]
    answers.status.data = [status('x', 'ok')]
    const result = await api.getBikeService(BIKE)
    expect(result.ok && result.value.items[0]).toMatchObject({ kind: 'other', name: 'Valves' })
  })
})

describe('addServiceItem and updateServiceItem', () => {
  const fields = {
    kind: 'chain' as const,
    name: 'ignored',
    intervalKm: 1000,
    intervalMonths: null,
    lastDoneOn: null,
    lastDoneKm: 12000,
  }

  it('saves the columns; only Other keeps a name', async () => {
    await api.addServiceItem(BIKE, fields)
    await api.updateServiceItem('i1', { ...fields, kind: 'other', name: 'Air filter' })
    expect(log).toEqual([
      `insert bike_service_items {"bike_id":"${BIKE}","kind":"chain","name":null,"last_done_on":null,"last_done_km":12000,"interval_km":1000,"interval_months":null}`,
      'update bike_service_items {"kind":"other","name":"Air filter","last_done_on":null,"last_done_km":12000,"interval_km":1000,"interval_months":null} id=i1',
    ])
  })

  it("the database's limit of 10 reads as tooManyItems", async () => {
    answers.insert = { error: { message: 'bike.too_many_service_items' } }
    expect(await api.addServiceItem(BIKE, fields)).toEqual({ ok: false, error: 'tooManyItems' })
  })
})

describe('markServiceDone', () => {
  const now = new Date(2026, 11, 8, 23, 30)

  it("starts again from today on the phone's calendar and saves a new odometer km as a reading", async () => {
    const result = await api.markServiceDone(BIKE, 'oil', 16200, 15000, now)
    expect(result).toEqual({ ok: true, value: undefined })
    expect(log).toEqual([
      'update bike_service_items {"last_done_on":"2026-12-08","last_done_km":16200} id=oil',
      `insert odometer_readings {"bike_id":"${BIKE}","km":16200,"source":"service"}`,
    ])
  })

  it('the same km as the latest reading, or none, adds no reading', async () => {
    await api.markServiceDone(BIKE, 'oil', 15000, 15000, now)
    await api.markServiceDone(BIKE, 'insp', null, 15000, now)
    expect(log).toEqual([
      'update bike_service_items {"last_done_on":"2026-12-08","last_done_km":15000} id=oil',
      'update bike_service_items {"last_done_on":"2026-12-08","last_done_km":null} id=insp',
    ])
  })

  it('a failed update saves no reading', async () => {
    answers.update = { error: { message: 'boom' } }
    expect(await api.markServiceDone(BIKE, 'oil', 16200, 15000, now)).toEqual({
      ok: false,
      error: 'unknown',
    })
    expect(log).toHaveLength(1)
  })
})
