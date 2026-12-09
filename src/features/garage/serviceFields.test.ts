import { describe, expect, it } from 'vitest'
import { readServiceForm, type ServiceFormValues } from './serviceFields'

const TODAY = '2026-12-08'
const values = (change: Partial<ServiceFormValues> = {}): ServiceFormValues => ({
  kind: 'oil',
  name: '',
  intervalKm: '6 000',
  intervalMonths: '12',
  lastDoneOn: '2026-06-01',
  lastDoneKm: '10.000',
  ...change,
})

describe('readServiceForm', () => {
  it('reads the numbers the way riders type them', () => {
    expect(readServiceForm(values(), TODAY)).toEqual({
      ok: true,
      fields: {
        kind: 'oil',
        name: null,
        intervalKm: 6000,
        intervalMonths: 12,
        lastDoneOn: '2026-06-01',
        lastDoneKm: 10000,
      },
    })
  })

  it('one interval is enough; with neither it asks for one', () => {
    expect(readServiceForm(values({ intervalMonths: '' }), TODAY).ok).toBe(true)
    expect(readServiceForm(values({ intervalKm: '' }), TODAY).ok).toBe(true)
    expect(readServiceForm(values({ intervalKm: '', intervalMonths: ' ' }), TODAY)).toEqual({
      ok: false,
      error: 'interval',
    })
  })

  it.each([
    [{ intervalKm: '199' }, 'intervalKm'],
    [{ intervalKm: '50001' }, 'intervalKm'],
    [{ intervalKm: 'lots' }, 'intervalKm'],
    [{ intervalMonths: '0' }, 'intervalMonths'],
    [{ intervalMonths: '49' }, 'intervalMonths'],
    [{ lastDoneOn: '2026-12-09' }, 'lastDoneOn'],
    [{ lastDoneOn: 'yesterday' }, 'lastDoneOn'],
    [{ lastDoneKm: '2000001' }, 'lastDoneKm'],
    [{ kind: 'other' as const, name: '  ' }, 'name'],
    [{ kind: 'other' as const, name: 'x'.repeat(41) }, 'name'],
  ])('refuses %j (%s)', (change, error) => {
    expect(readServiceForm(values(change), TODAY)).toEqual({ ok: false, error })
  })

  it('today counts as done; empty last-done fields are null', () => {
    expect(readServiceForm(values({ lastDoneOn: TODAY }), TODAY).ok).toBe(true)
    const read = readServiceForm(values({ lastDoneOn: '', lastDoneKm: '' }), TODAY)
    expect(read.ok && [read.fields.lastDoneOn, read.fields.lastDoneKm]).toEqual([null, null])
  })

  it('a name only for Other, tidied', () => {
    const other = readServiceForm(values({ kind: 'other', name: '  Air   filter ' }), TODAY)
    expect(other.ok && other.fields.name).toBe('Air filter')
    const oil = readServiceForm(values({ name: 'left over' }), TODAY)
    expect(oil.ok && oil.fields.name).toBeNull()
  })
})
