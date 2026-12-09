import type { TFunction } from 'i18next'
import { describe, expect, it } from 'vitest'
import en from '../../i18n/en.json'
import type { ServiceStatus } from '../../lib/api/service'
import { formatDay, localDay, serviceName, serviceShare, serviceWhen } from './serviceText'

// The English texts, with their placeholders filled in, as i18next would.
const t = ((key: string, values: Record<string, string> = {}) => {
  const text = key
    .split('.')
    .reduce<unknown>((node, part) => (node as Record<string, unknown>)[part], en)
  return String(text).replace(/\{\{(\w+)\}\}/g, (_, name: string) => values[name] ?? '')
}) as unknown as TFunction

const NOW = new Date(2026, 11, 8)
const status = (values: Partial<ServiceStatus>): ServiceStatus => ({
  due: 'ok',
  dueKm: null,
  dueOn: null,
  kmLeft: null,
  daysLeft: null,
  ...values,
})

describe('serviceName', () => {
  it('is the kind, or the rider’s own name for Other', () => {
    expect(serviceName({ kind: 'oil', name: null }, t)).toBe('Oil')
    expect(serviceName({ kind: 'other', name: 'Air filter' }, t)).toBe('Air filter')
    expect(serviceName({ kind: 'other', name: null }, t)).toBe('Other')
  })
})

describe('formatDay', () => {
  it('reads YYYY-MM-DD on the phone’s calendar, never a day early', () => {
    expect(localDay('2027-05-14')).toEqual(new Date(2027, 4, 14))
  })

  it('adds the year only when it isn’t this year (British English: day first)', () => {
    expect(formatDay('2026-12-24', 'en', NOW)).toBe('24 December')
    expect(formatDay('2027-05-14', 'en', NOW)).toBe('14 May 2027')
  })
})

describe('serviceWhen', () => {
  it('km left and the date, nearer first', () => {
    expect(
      serviceWhen(
        status({ kmLeft: 1200, dueKm: 16000, dueOn: '2026-12-24', daysLeft: 16 }),
        t,
        'en',
        NOW,
      ),
    ).toBe('in about 1,200 km · by 24 December')
  })

  it('overdue and due now', () => {
    expect(serviceWhen(status({ due: 'due', kmLeft: -300, dueKm: 16000 }), t, 'en', NOW)).toBe(
      '300 km overdue',
    )
    expect(serviceWhen(status({ due: 'due', kmLeft: 0, dueKm: 16000 }), t, 'en', NOW)).toBe(
      'due now',
    )
    expect(
      serviceWhen(status({ due: 'due', dueOn: '2026-12-01', daysLeft: -7 }), t, 'en', NOW),
    ).toBe('was due on 1 December')
  })

  it('without an odometer reading: the km it is due at', () => {
    expect(serviceWhen(status({ due: null, dueKm: 18000 }), t, 'en', NOW)).toBe('due at 18,000 km')
  })

  it('without a last-done date or km: not counted yet', () => {
    expect(serviceWhen(status({ due: null }), t, 'en', NOW)).toBe(
      'not counted yet: add when it was last done',
    )
  })

  it('writes numbers the way the language does', () => {
    // Latvian groups thousands only from five digits: 1200, but 12 000.
    expect(serviceWhen(status({ kmLeft: 12000, dueKm: 1 }), t, 'lv', NOW)).toMatch(/12\s000 km/)
  })
})

describe('serviceShare', () => {
  it('is the nearer of km and time, from 0 to 1', () => {
    const row = {
      intervalKm: 6000,
      intervalMonths: 12,
      status: status({ kmLeft: 3000, daysLeft: 365 }),
    }
    expect(serviceShare(row)).toBeCloseTo(0.5)
    expect(serviceShare({ ...row, status: status({ kmLeft: -50, daysLeft: 10 }) })).toBe(0)
    expect(serviceShare({ ...row, status: status({ kmLeft: 9000 }) })).toBe(1)
  })

  it('is null when nothing is counted', () => {
    expect(serviceShare({ intervalKm: 6000, intervalMonths: null, status: status({}) })).toBeNull()
  })
})
