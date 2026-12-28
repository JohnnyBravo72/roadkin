import { describe, expect, it } from 'vitest'
import { nextStop, setCheckedIn, takeCheckedIn } from './stops'

const stops = [
  { id: 'a', lng: 24.03, lat: 57.06 },
  { id: 'b', lng: 24.39, lat: 57.26 },
  { id: 'c', lng: 24.36, lat: 57.75 },
]
const base = {
  states: undefined,
  inOrder: false,
  started: true,
  picked: null,
  phone: null,
}
const next = (options: Partial<Parameters<typeof nextStop>[1]>) =>
  nextStop(stops, { ...base, ...options })?.id ?? null

describe('the next stop', () => {
  it('in order: the first one left, whatever is nearer or picked', () => {
    const phone: [number, number] = [24.36, 57.75]
    expect(next({ inOrder: true, phone, picked: 'c' })).toBe('a')
    expect(next({ inOrder: true, states: { a: 'done', b: 'checking' } })).toBe('c')
  })

  it('in any order: the nearest one left, or the one picked on the map', () => {
    const phone: [number, number] = [24.36, 57.7]
    expect(next({ phone })).toBe('c')
    expect(next({ phone, states: { c: 'done' } })).toBe('b')
    expect(next({ phone, picked: 'a' })).toBe('a')
    // A picked stop that is done meanwhile gives way to the nearest one left.
    expect(next({ phone, picked: 'a', states: { a: 'done' } })).toBe('c')
    expect(next({ states: { a: 'done' } })).toBe('b')
  })

  it('before the rider starts: the first one', () => {
    expect(next({ started: false, phone: [24.36, 57.75] })).toBe('a')
  })

  it('a stop whose photo is still due, or that was rejected, is not done', () => {
    expect(next({ inOrder: true, states: { a: 'done', b: 'awaitingPhoto' } })).toBe('b')
    expect(next({ inOrder: true, states: { a: 'done', c: 'done' } })).toBe('b')
  })

  it('is none once all are done', () => {
    expect(next({ states: { a: 'done', b: 'done', c: 'checking' } })).toBeNull()
  })
})

it('coming from a check-in counts once, for that quest', () => {
  setCheckedIn('q')
  expect(takeCheckedIn('q')).toBe(true)
  expect(takeCheckedIn('q')).toBe(false)
  setCheckedIn('q')
  expect(takeCheckedIn('other')).toBe(false)
})
