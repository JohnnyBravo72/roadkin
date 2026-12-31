import { describe, expect, it } from 'vitest'
import { countLines, readOn } from './phoneRide'
import type { PhoneRecorder } from './phoneRecorder'
import { emptyLog, type RidePoint } from './rideLog'

const T = Date.UTC(2026, 11, 30, 10)
const lat = (metres: number) => (56.95 + metres / 111_195).toFixed(6)
/** One reading, `s` seconds into the ride. */
const p = (s: number, metres: number, acc = 5) =>
  `P,${T + s * 1000},${lat(metres)},24.100000,${acc}\n`
const e = (s: number, kind: string) => `E,${T + s * 1000},${kind}\n`
/** Riding from one second to another at 20 m a second. */
const riding = (from: number, to: number, offset = 0) =>
  Array.from({ length: to - from + 1 }, (_, i) => p(from + i, offset + (from + i) * 20)).join('')
const ride = { log: emptyLog, startedAt: T, restarted: false, until: null }

describe('countLines', () => {
  it('counts a ride with the phone locked as one piece, however it is read', () => {
    const text =
      e(0, 'started') +
      riding(1, 60) +
      e(60, 'screenOff') +
      riding(61, 1200) +
      e(1200, 'screenOn') +
      riding(1201, 1210)
    const whole = countLines(text, ride, [])
    expect(whole.log.gaps).toEqual([])
    expect(whole.log.piece).toBe(0)
    expect(whole.log.distanceM / 1000).toBeCloseTo(24.2, 1)

    // Closed halfway and opened again: the same ride.
    const cut = text.indexOf('\n', text.length / 2) + 1
    const first = countLines(text.slice(0, cut), ride, [])
    const second = countLines(text.slice(cut), { ...ride, ...first }, first.points)
    expect(second.log).toEqual(whole.log)
    expect([...first.points, ...second.points]).toEqual(whole.points)
  })

  it('marks missing readings, and the time the recorder was off, as gaps', () => {
    const tunnel = countLines(riding(1, 60) + riding(100, 160), ride, [])
    expect(tunnel.log.gaps).toEqual([[T + 60_000, T + 100_000]])
    // The phone died at 60 s; opened again at the same spot 10 s later.
    const died = countLines(riding(1, 60) + e(69, 'started') + p(70, 1200), ride, [])
    expect(died.log.gaps).toEqual([[T + 60_000, T + 70_000]])
    expect(died.restarted).toBe(false)
  })

  it('remembers a new start until a reading has come after it', () => {
    const first = countLines(riding(1, 60) + e(69, 'started'), ride, [])
    expect(first.restarted).toBe(true)
    // Too inaccurate to use.
    const waiting = countLines(p(70, 1200, 80), { ...ride, ...first }, first.points)
    expect(waiting.restarted).toBe(true)
    const then = countLines(p(71, 1200), { ...ride, ...waiting }, first.points)
    expect(then.log.gaps).toHaveLength(1)
  })

  it('ends where the rider stopped once the recorder says they stood still', () => {
    const stood = Array.from({ length: 180 }, (_, i) => p(61 + i * 10, 1200)).join('')
    const { over, points } = countLines(
      riding(1, 60) + stood + e(1861, 'stoodStill') + e(1862, 'stopped') + riding(1900, 1910),
      ride,
      [],
    )
    expect(over?.endedBy).toBe('standing')
    // Within 50 m of where it stood.
    expect(over!.endedAt).toBeGreaterThanOrEqual(T + 57_000)
    expect(over!.endedAt).toBeLessThanOrEqual(T + 61_000)
    expect(points.at(-1)![3]).toBeLessThanOrEqual(T + 61_000)
  })

  it('takes nothing after Stop', () => {
    const { log } = countLines(riding(1, 60), { ...ride, until: T + 30_000 }, [])
    expect(log.last?.t).toBe(T + 30_000)
  })

  it('skips half a line, as a phone that dies leaves one', () => {
    const points: RidePoint[] = countLines(riding(1, 5) + 'P,1766', ride, []).points
    expect(points).toHaveLength(5)
  })
})

it('reads a long ride in parts, and says whether the recorder still runs after the last', async () => {
  const parts = ['one\n', 'two\n']
  const recorder = {
    read: (from: number) =>
      Promise.resolve({ running: from < 2, text: parts[from] ?? '', next: Math.min(from + 1, 2) }),
  } as unknown as PhoneRecorder
  expect(await readOn(recorder, 0)).toEqual({ text: 'one\ntwo\n', next: 2, running: false })
})
