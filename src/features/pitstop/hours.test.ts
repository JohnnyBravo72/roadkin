import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { DAYS } from '../../lib/api/partners'
import { hoursLines, isAllDay, isHoliday, openState, osmWeek } from './hours'

const lines = (text: string) =>
  hoursLines(osmWeek(text)!.days).map(
    ({ from, to, pairs }) =>
      `${DAYS[from]}-${DAYS[to]} ${pairs.map((pair) => pair.join('–')).join(', ') || 'closed'}`,
  )

describe('osmWeek and hoursLines', () => {
  it.each([
    ['Mo-Su 11:00-23:00', ['mon-sun 11:00–23:00']],
    ['11:00-23:00', ['mon-sun 11:00–23:00']],
    ['9:00 - 18:00', ['mon-sun 09:00–18:00']],
    [
      'Mo-Fr 10:00-19:00; Sa 10:00-15:00',
      ['mon-fri 10:00–19:00', 'sat-sat 10:00–15:00', 'sun-sun closed'],
    ],
    [
      'Mo-Fr 10:00-19:00, Sa 10:00-15:00',
      ['mon-fri 10:00–19:00', 'sat-sat 10:00–15:00', 'sun-sun closed'],
    ],
    [
      'Mo-Th,Su 12:00-20:00; Fr, Sa 12:00-23:00',
      ['mon-thu 12:00–20:00', 'fri-sat 12:00–23:00', 'sun-sun 12:00–20:00'],
    ],
    [
      'Sa-We 10:00-18:00; Th-Fr off',
      ['mon-wed 10:00–18:00', 'thu-fri closed', 'sat-sun 10:00–18:00'],
    ],
    [
      'Mo-Su 10:00-20:00; Fr,Sa 10:00-22:00',
      ['mon-thu 10:00–20:00', 'fri-sat 10:00–22:00', 'sun-sun 10:00–20:00'],
    ],
    ['Mo-Su 10:00-13:00,14:00-18:00', ['mon-sun 10:00–13:00, 14:00–18:00']],
  ])('%s', (text, expected) => {
    expect(lines(text)).toEqual(expected)
  })

  it('knows round the clock and public holidays', () => {
    expect(isAllDay(osmWeek('24/7')!.days.mon!)).toBe(true)
    expect(osmWeek('Mo-Fr 10:00-19:00; PH off')).toMatchObject({ holidays: [] })
    expect(osmWeek('Mo-Su,PH 10:00-19:00')).toMatchObject({ holidays: [['10:00', '19:00']] })
  })

  it.each([
    'by_appointment',
    'Mo-Su 10:00+',
    'Apr-Oct Mo-Su 10:00-20:00',
    'sunrise-sunset',
    'Mo-Fr 10:00-19:00 "call"',
    '',
  ])('never guesses: %s', (text) => {
    expect(osmWeek(text)).toBeNull()
  })

  it('reads at least nine in ten of our own places', () => {
    const texts = readdirSync('public/places')
      .filter((file) => file.endsWith('.geojson'))
      .flatMap(
        (file) =>
          (
            JSON.parse(readFileSync(`public/places/${file}`, 'utf8')) as {
              features: { properties: { opening_hours?: string } }[]
            }
          ).features,
      )
      .flatMap((feature) => feature.properties.opening_hours ?? [])
    expect(texts.filter((text) => osmWeek(text)).length / texts.length).toBeGreaterThan(0.9)
  })
})

describe('openState', () => {
  const at = (iso: string) => new Date(iso)
  const shop = osmWeek('Mo-Fr 10:00-19:00; Sa 10:00-15:00')!.days
  // Monday 7 December 2026; Latvia is two hours ahead of UTC in winter.
  it('follows Latvian time, whatever the phone says', () => {
    expect(openState(shop, at('2026-12-07T07:59:00Z'))).toEqual({ open: false, opens: '10:00' })
    expect(openState(shop, at('2026-12-07T08:00:00Z'))).toEqual({ open: true, until: '19:00' })
    expect(openState(shop, at('2026-12-07T17:00:00Z'))).toEqual({ open: false, opens: null })
    // In July it is three hours ahead.
    expect(openState(shop, at('2027-07-05T07:00:00Z'))).toEqual({ open: true, until: '19:00' })
  })

  it('goes past midnight, and never closes when open round the clock', () => {
    const bar = osmWeek('Fr-Sa 18:00-02:00')!.days
    expect(openState(bar, at('2026-12-11T23:30:00Z'))).toEqual({ open: true, until: '02:00' })
    expect(openState(bar, at('2026-12-13T00:30:00Z'))).toEqual({ open: false, opens: null })
    expect(openState(osmWeek('24/7')!.days, at('2026-12-07T01:00:00Z'))).toEqual({
      open: true,
      until: null,
    })
    // A partner's night is two pairs in the database.
    const night = { fri: [['18:00', '24:00']], sat: [['00:00', '02:00']] } as const
    expect(openState(night as never, at('2026-12-11T20:00:00Z'))).toEqual({
      open: true,
      until: '02:00',
    })
  })

  it("says nothing on Latvia's public holidays", () => {
    expect(openState(shop, at('2026-12-25T10:00:00Z'))).toBeNull()
    for (const day of ['2027-03-26', '2027-03-29', '2027-05-04', '2028-04-17', '2028-11-20']) {
      expect(isHoliday(at(`${day}T00:00:00Z`))).toBe(true)
    }
    for (const day of ['2027-03-30', '2026-12-28', '2027-05-05']) {
      expect(isHoliday(at(`${day}T00:00:00Z`))).toBe(false)
    }
  })
})
