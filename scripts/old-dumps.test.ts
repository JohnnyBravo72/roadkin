import { describe, expect, it } from 'vitest'
import { oldDumps } from './old-dumps.ts'

const NOW = Date.UTC(2027, 0, 10, 12)

describe('oldDumps', () => {
  it('picks copies older than 14 days, to the second', () => {
    const names = [
      '2026-12-20T10-00-00',
      '2026-12-27T11-59-59',
      '2026-12-27T12-00-00',
      '2027-01-09T08-00-00',
    ]
    expect(oldDumps(names, NOW)).toEqual(['2026-12-20T10-00-00', '2026-12-27T11-59-59'])
  })

  it('always keeps the newest, however old', () => {
    expect(oldDumps(['2026-10-01T10-00-00'], NOW)).toEqual([])
    expect(oldDumps(['2026-10-02T10-00-00', '2026-10-01T10-00-00'], NOW)).toEqual([
      '2026-10-01T10-00-00',
    ])
  })

  it('leaves everything that is not a copy alone', () => {
    const names = [
      'push-keys.txt',
      'notes',
      '2020-01-01',
      '2020-01-01T10-00-00.zip',
      '2027-01-09T08-00-00',
    ]
    expect(oldDumps(names, NOW)).toEqual([])
  })
})
