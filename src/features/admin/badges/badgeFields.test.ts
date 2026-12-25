import { describe, expect, it } from 'vitest'
import type { BadgeFields } from '../../../lib/api/badges'
import { badgeError, daysBetween, lockedOnceLive, mayPay } from './badgeFields'

const fields = (extra: Partial<BadgeFields> = {}): BadgeFields => ({
  slug: 'first-quest',
  category: 'quests',
  name: { en: 'First quest', lv: 'Pirmais uzdevums' },
  how: { en: 'Complete a quest.', lv: 'Pabeidz uzdevumu.' },
  icon: 'trophy',
  tone: 'sun',
  rule: 'quests',
  threshold: 1,
  questId: null,
  themeId: null,
  points: 0,
  startsOn: null,
  endsOn: null,
  position: 0,
  status: 'draft',
  ...extra,
})

describe('a badge before saving', () => {
  it('is fine as the database would take it', () => {
    expect(badgeError(fields())).toBeNull()
    expect(badgeError(fields({ points: 25 }))).toBeNull()
    expect(badgeError(fields({ rule: 'km', threshold: 1000, points: 250 }))).toBeNull()
  })

  it('needs a short address name, and its name and how to earn it in English and Latvian', () => {
    expect(badgeError(fields({ slug: 'First Quest' }))).toBe('slug')
    expect(badgeError(fields({ name: { en: 'First quest' } }))).toBe('name')
    expect(badgeError(fields({ how: { lv: 'Pabeidz.' } }))).toBe('how')
    expect(badgeError(fields({ name: { en: 'x'.repeat(41), lv: 'y' } }))).toBe('name')
  })

  it('names the quest or the theme its rule needs', () => {
    expect(badgeError(fields({ rule: 'quest' }))).toBe('quest')
    expect(badgeError(fields({ rule: 'quest', questId: 'q1', threshold: 0 }))).toBeNull()
    expect(badgeError(fields({ rule: 'theme' }))).toBe('theme')
    expect(badgeError(fields({ threshold: 0 }))).toBe('threshold')
  })

  it('pays nothing or 25 to 250 points, and only for quests, check-ins or recorded km', () => {
    expect(badgeError(fields({ points: 10 }))).toBe('points')
    expect(badgeError(fields({ points: 300 }))).toBe('points')
    expect(badgeError(fields({ rule: 'bikes', points: 50 }))).toBe('pointsRule')
    expect(badgeError(fields({ rule: 'friends', points: 0 }))).toBeNull()
    expect(mayPay('checkins')).toBe(true)
    expect(mayPay('ride_outs_led')).toBe(false)
  })

  it('as a limited edition, has both days, at least a week apart', () => {
    expect(badgeError(fields({ startsOn: '2027-06-20' }))).toBe('dates')
    expect(badgeError(fields({ startsOn: '2027-06-20', endsOn: '2027-06-26' }))).toBe('week')
    expect(badgeError(fields({ startsOn: '2027-06-20', endsOn: '2027-06-27' }))).toBeNull()
    expect(daysBetween('2027-03-27', '2027-04-03')).toBe(7)
  })

  it('keeps what earns it once published', () => {
    expect(lockedOnceLive(null)).toBe(false)
    expect(lockedOnceLive('draft')).toBe(false)
    expect(lockedOnceLive('published')).toBe(true)
    expect(lockedOnceLive('retired')).toBe(true)
  })
})
