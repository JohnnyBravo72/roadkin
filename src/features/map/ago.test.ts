import { describe, expect, it } from 'vitest'
import { ago } from './ago'

const NOW = Date.parse('2026-12-28T12:00:00Z')
const before = (minutes: number) => ago(new Date(NOW - minutes * 60_000).toISOString(), 'en', NOW)

describe('ago', () => {
  it('says minutes, hours, then days', () => {
    expect(before(0)).toMatch(/^1 min/)
    expect(before(20)).toMatch(/^20 min/)
    expect(before(90)).toMatch(/^2 h/)
    expect(before(3 * 24 * 60)).toMatch(/^3 days/)
  })
})
