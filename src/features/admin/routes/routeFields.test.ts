import { describe, expect, it } from 'vitest'
import type { RouteFields } from '../../../lib/api/routes'
import { routeError, toggleKind } from './routeFields'

const fields = (change: Partial<RouteFields> = {}): RouteFields => ({
  title: { en: 'Coast north of Riga', lv: 'Piekraste' },
  summary: {},
  kinds: [],
  surface: 'paved',
  learnerFriendly: false,
  questId: null,
  testersOnly: false,
  ...change,
})

describe('routeError', () => {
  it('lets a draft without texts through: publishing asks for them', () => {
    expect(routeError(fields({ title: {} }))).toBeNull()
  })

  it('refuses a title over 80 characters and a summary over 600, in any language', () => {
    expect(routeError(fields({ title: { ru: 'x'.repeat(81) } }))).toBe('title')
    expect(routeError(fields({ summary: { lv: 'x'.repeat(601) } }))).toBe('summary')
    const longest = fields({ title: { en: 'x'.repeat(80) }, summary: { en: 'x'.repeat(600) } })
    expect(routeError(longest)).toBeNull()
  })
})

describe('toggleKind', () => {
  it("keeps the library's order, each kind once", () => {
    expect(toggleKind(['forest'], 'coast')).toEqual(['coast', 'forest'])
    expect(toggleKind(['coast', 'forest'], 'coast')).toEqual(['forest'])
    expect(toggleKind([], 'abroad')).toEqual(['abroad'])
  })
})
