import { afterEach, describe, expect, it, vi } from 'vitest'
import { parseLines, phoneRecorder } from './phoneRecorder'
import { buildPhoneReport, phoneGaps, screenOffSpans } from './phoneReport'
import type { GpsCheck, TestSession } from './session'

const T = Date.UTC(2026, 11, 30, 10)
const MIN = 60_000

afterEach(() => {
  delete (window as { Capacitor?: unknown }).Capacitor
})

/** A ride north at 15 m a second, a reading a second, from `from` to `to` minutes. */
function ride(from: number, to: number) {
  const fixes = []
  for (let s = from * 60; s <= to * 60; s++)
    fixes.push({ t: T + s * 1000, lat: 57 + (s * 15) / 111_195, lon: 24, acc: 5 })
  return fixes
}

function session(over: Partial<TestSession> = {}): TestSession {
  return {
    version: 1,
    native: true,
    startedAt: T,
    stoppedAt: T + 20 * MIN,
    app: '0.9.41',
    device: 'Android · installed app',
    fixes: ride(0, 20),
    events: [
      { t: T, kind: 'battery', detail: '84' },
      { t: T + MIN, kind: 'screenOff' },
      { t: T + 19 * MIN, kind: 'screenOn' },
      { t: T + 20 * MIN, kind: 'battery', detail: '82 charging' },
    ],
    signals: [],
    ...over,
  }
}

describe('phoneRecorder', () => {
  it('is null in a browser', () => {
    expect(phoneRecorder()).toBeNull()
  })

  it('calls the Android recorder in the app', async () => {
    const nativePromise = vi.fn().mockResolvedValue({ running: true, text: '', next: 7 })
    Object.assign(window, { Capacitor: { isNativePlatform: () => true, nativePromise } })
    await phoneRecorder()!.start({ resume: true })
    await phoneRecorder()!.read(7)
    expect(nativePromise.mock.calls).toEqual([
      ['PhoneRecorder', 'start', { resume: true }],
      ['PhoneRecorder', 'read', { from: 7 }],
    ])
  })
})

describe('parseLines', () => {
  it('reads readings and events, and skips what it does not know', () => {
    const text = [
      `E,${T},started,samsung Android 16`,
      `P,${T + 1000},56.950000,24.100000,6`,
      `E,${T + 2000},screenOff`,
      `E,${T + 2000},somethingNew`,
      `P,${T + 3000},broken`,
      `G,${T + 10_000},1,14,3,22,1,9,0,8`,
      `G,${T + 20_000},1,14`,
      '',
    ].join('\n')
    expect(parseLines(text)).toEqual({
      fixes: [{ t: T + 1000, lat: 56.95, lon: 24.1, acc: 6 }],
      events: [
        { t: T, kind: 'recorderStarted', detail: 'samsung Android 16' },
        { t: T + 2000, kind: 'screenOff' },
      ],
      gps: [
        {
          t: T + 10_000,
          on: true,
          inView: 14,
          used: 3,
          strongest: 22,
          statusAgeS: 1,
          androidAgeS: 9,
          readingAgeS: 8,
        },
      ],
    })
  })
})

describe('the locked-phone report', () => {
  it('passes a ride recorded all the way with the screen off, and says no position', () => {
    const text = buildPhoneReport(session(), 18)
    expect(text).toContain('Check 1, records with the phone locked, no gap over 1 min: PASS')
    expect(text).toContain('Check 2, distance within 5 % of the reference: PASS')
    expect(text).toContain('Screen off: 18 min of it, longest 18 min')
    expect(text).toContain('Longest wait for a reading with the screen off: 1 s')
    expect(text).toContain('Battery: 84 % at the start, 82 % (charging) at the end')
    expect(text).not.toMatch(/57\.\d|24\.0|lat|lon\b/)
  })

  it('fails on a gap with the screen off: here that is what is tested', () => {
    const fixes = [...ride(0, 5), ...ride(9, 20)]
    expect(buildPhoneReport(session({ fixes }), null)).toContain('FAIL (1 gap over 1 min)')
  })

  it('counts the time after the last reading: a recorder the phone stopped for good', () => {
    const stopped = session({ fixes: ride(0, 5) })
    expect(phoneGaps(stopped, T + 20 * MIN)).toEqual([{ from: T + 5 * MIN, to: T + 20 * MIN }])
    expect(buildPhoneReport(stopped, null)).toContain('FAIL (1 gap over 1 min)')
  })

  it('says there were no readings with the screen off, never a wait of 0 s', () => {
    const fixes = [...ride(0, 0.9), ...ride(19.1, 20)]
    const text = buildPhoneReport(session({ fixes }), null)
    expect(text).toContain('No readings with the screen off')
    expect(text).not.toContain('Longest wait')
    expect(text).toContain('FAIL (1 gap over 1 min)')
  })

  it('counts a wait that ends only when the screen comes on', () => {
    const fixes = [...ride(0, 2), ...ride(19.1, 20)]
    expect(buildPhoneReport(session({ fixes }), null)).toContain(
      'Longest wait for a reading with the screen off: 17 min',
    )
  })

  it("tells battery saver and the phone's rule for location, at the start and at each change", () => {
    const events = [
      { t: T, kind: 'batterySaver' as const, detail: 'off' },
      { t: T, kind: 'locationRule' as const, detail: '0' },
      { t: T + 5 * MIN, kind: 'batterySaver' as const, detail: 'on' },
      { t: T + 5 * MIN, kind: 'locationRule' as const, detail: '1' },
    ]
    const text = buildPhoneReport(session({ events }), null)
    expect(text).toContain('Battery saver: off, then on')
    expect(text).toContain(
      "The phone's rule for location: no limit (0), then GPS stops with the screen off (1)",
    )
    expect(text).toMatch(/the phone's rule for location: GPS stops with the screen off \(1\)$/m)
    expect(text).toContain(
      'Longest wait for a reading with the screen off: the screen was never off',
    )
    expect(buildPhoneReport(session(), null)).toContain('Battery saver: not known')
  })

  it('fails without a single reading', () => {
    expect(buildPhoneReport(session({ fixes: [] }), null)).toContain('FAIL (no reading at all)')
  })

  it("doesn't judge a phone locked for under ten minutes", () => {
    const events = [
      { t: T + MIN, kind: 'screenOff' as const },
      { t: T + 5 * MIN, kind: 'screenOn' as const },
    ]
    expect(buildPhoneReport(session({ events }), null)).toContain(
      'Not locked long enough to judge (4 min, at least 10 min needed)',
    )
  })

  it('a screen still off at the end counts to the end', () => {
    expect(screenOffSpans([{ t: T, kind: 'screenOff' }], T + MIN)).toEqual([
      { from: T, to: T + MIN },
    ])
  })
})

describe('why there was a gap', () => {
  /** A gap from 5 to 7 minutes, and what the recorder noted every 10 s all along. */
  function gapped(during: (since: number) => Partial<GpsCheck> | null, moved = true) {
    const gps: GpsCheck[] = []
    for (let s = 10; s < 20 * 60; s += 10) {
      const since = s - 5 * 60
      const inGap = since > 0 && since < 120
      const note = inGap ? during(since) : {}
      if (note)
        gps.push({
          t: T + s * 1000,
          on: true,
          inView: 20,
          used: 12,
          strongest: 38,
          statusAgeS: 0,
          androidAgeS: inGap ? since : 0,
          readingAgeS: inGap ? since : 0,
          ...note,
        })
    }
    const after = ride(7, 20)
    const fixes = moved ? [...ride(0, 5), ...after] : [...ride(0, 5), ...after.map(still)]
    return buildPhoneReport(session({ fixes, gps }), null)
  }
  /** The ride goes on from where the gap began: 120 s at 15 m less. */
  const still = (fix: { t: number; lat: number; lon: number; acc: number }) => ({
    ...fix,
    lat: fix.lat - (120 * 15) / 111_195,
  })

  it('weak GPS: it was on, with too few satellites', () => {
    const text = gapped(() => ({ inView: 9, used: 2, strongest: 21 }))
    expect(text).toContain('1800 m between its ends (moved); accuracy 5 m before, 5 m after')
    expect(text).toContain('Satellites: 9 in view, 2 used, strongest 21 dB')
    expect(text).toContain('Likely cause: weak GPS: too few satellites')
  })

  it('a paused GPS: the phone said it was off, or told nothing any more', () => {
    expect(gapped(() => ({ on: false }), false)).toContain(
      'Likely cause: the phone paused its GPS while it stood still',
    )
    const silent = gapped((since) => ({ statusAgeS: since }))
    expect(silent).toMatch(/Likely cause: the phone paused its GPS$/m)
    expect(silent).toContain('Satellites: the phone told nothing')
  })

  it('positions Android had, but kept', () => {
    expect(gapped(() => ({ androidAgeS: 0 }))).toContain(
      "Likely cause: Android had positions, but didn't pass them on to RoadKin",
    )
  })

  it('a recorder that was asleep itself', () => {
    expect(gapped(() => null)).toContain('Likely cause: the phone put RoadKin to sleep')
  })

  it("doesn't guess: enough satellites, or a recording without the notes", () => {
    expect(gapped(() => ({}))).toContain('Likely cause: not clear')
    const old = session({ fixes: [...ride(0, 5), ...ride(7, 20)] })
    expect(buildPhoneReport(old, null)).toContain('Likely cause: not known')
  })
})
